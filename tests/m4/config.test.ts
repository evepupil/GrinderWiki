import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseCategory, parseSite } from '../../packages/catalog/src/index.js';
import type { CategoryDefinition, SiteConfig } from '../../packages/catalog/src/types.js';
import { openCatalog } from '@wiki-forge/storage';
import { runInit } from '../../apps/cli/src/commands/init.js';

const BASE_SITE: SiteConfig = {
  id: 'field-notes',
  name: 'Field Notes',
  locale: 'en-US',
  origin: null,
  contactEmail: null,
  accentColor: '#2454B8',
  adsEnabled: false,
};

function categoryFixture(id: string, name: string): CategoryDefinition {
  return {
    id,
    schemaVersion: 1,
    name,
    productName: 'instrument',
    productNamePlural: 'instruments',
    groups: [{ key: 'basics', label: 'Basics' }],
    parameters: [
      {
        key: 'material',
        label: 'Material',
        description: 'Primary construction material.',
        group: 'basics',
        type: 'text',
        unit: null,
        options: [],
        sortable: false,
      },
    ],
    listFields: ['material'],
    requiredFields: [],
    minimumFacts: 0,
  };
}

function temporaryDirectory(prefix: string): string {
  const windowsTemp = process.env['LOCALAPPDATA'];
  const baseDirectory = windowsTemp ? join(windowsTemp, 'Temp') : tmpdir();
  mkdirSync(baseDirectory, { recursive: true });
  return mkdtempSync(join(baseDirectory, prefix));
}

async function withTemporaryDirectory<T>(
  prefix: string,
  run: (directory: string) => Promise<T>,
): Promise<T> {
  const directory = temporaryDirectory(prefix);
  try {
    return await run(directory);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

function writeCategory(path: string, category: CategoryDefinition): void {
  writeFileSync(path, JSON.stringify(category, null, 2));
}

describe('M4 site and category configuration contract', () => {
  it('accepts optional hosted assets and deployment settings while ads remain off without an account', () => {
    const parsed = parseSite({
      ...BASE_SITE,
      logoUrl: 'https://assets.example.test/brand/logo.svg',
      databaseBaseUrl: 'https://cdn.example.test/catalog/v1',
      deployment: {
        workerName: 'field-notes-preview',
        bucket: 'field-notes-public',
        objectPrefix: 'published/catalogs',
      },
    });

    expect(parsed.logoUrl).toBe('https://assets.example.test/brand/logo.svg');
    expect(parsed.databaseBaseUrl).toBe('https://cdn.example.test/catalog/v1');
    expect(parsed.adsEnabled).toBe(false);
    expect(parsed.advertising).toBeUndefined();
  });

  it('rejects non-origin values and credentials in the site origin', () => {
    for (const origin of [
      'https://catalog.example.test/products',
      'https://reader:secret@catalog.example.test',
      'https://catalog.example.test/?preview=1',
      'ftp://catalog.example.test',
    ]) {
      expect(() => parseSite({ ...BASE_SITE, origin })).toThrow();
    }
  });

  it.each([
    'file:///etc/passwd',
    'javascript:alert(1)',
    'https://reader:secret@assets.example.test/logo.svg',
    '/images/logo.svg',
  ])('rejects unsafe logo URL %s', (logoUrl) => {
    expect(() => parseSite({ ...BASE_SITE, logoUrl })).toThrow();
  });

  it.each([
    'http://catalog.example.test',
    'https://reader:secret@catalog.example.test',
    'https://catalog.example.test/data?download=1',
    'ftp://catalog.example.test/data',
  ])('rejects unsafe database URL %s', (databaseBaseUrl) => {
    expect(() => parseSite({ ...BASE_SITE, databaseBaseUrl })).toThrow();
  });

  it('rejects site identifiers and object prefixes that could escape their directories', () => {
    for (const id of ['../outside', 'North', 'one/two', 'one\\two', '..']) {
      expect(() => parseSite({ ...BASE_SITE, id })).toThrow();
    }

    for (const objectPrefix of [
      '../private',
      'catalog/../../private',
      '/absolute/catalog',
      'catalog\\private',
      'catalog/%2e%2e/private',
    ]) {
      expect(() =>
        parseSite({
          ...BASE_SITE,
          deployment: {
            workerName: 'field-notes-preview',
            bucket: 'field-notes-public',
            objectPrefix,
          },
        }),
      ).toThrow();
    }
  });

  it('keeps advertising optional when disabled and requires complete non-placeholder authorization when enabled', () => {
    expect(parseSite(BASE_SITE).adsEnabled).toBe(false);

    const enabled = { ...BASE_SITE, adsEnabled: true };
    expect(() => parseSite(enabled)).toThrow();
    expect(() =>
      parseSite({
        ...enabled,
        advertising: {
          publisherId: 'ca-pub-9876543210123456',
          slotId: '9876543210',
          adsTxt: [],
        },
      }),
    ).toThrow();
    expect(() =>
      parseSite({
        ...enabled,
        advertising: {
          publisherId: 'ca-pub-1111111111111111',
          slotId: '1234567890',
          adsTxt: ['google.com, pub-1111111111111111, DIRECT, f08c47fec0942fa0'],
        },
      }),
    ).toThrow();

    const complete = parseSite({
      ...enabled,
      advertising: {
        publisherId: 'ca-pub-9876543210123456',
        slotId: '9876543210',
        adsTxt: ['google.com, pub-9876543210123456, DIRECT, f08c47fec0942fa0'],
      },
    });
    expect(complete.adsEnabled).toBe(true);
    expect(complete.advertising?.publisherId).toBe('ca-pub-9876543210123456');
  });

  it('preserves optional singular and plural product names and rejects blank labels', () => {
    const fixture = categoryFixture('field-tools', 'Field tools');
    expect(parseCategory(fixture).productName).toBe('instrument');
    expect(parseCategory(fixture).productNamePlural).toBe('instruments');

    const withoutLabels = { ...fixture } as Record<string, unknown>;
    delete withoutLabels['productName'];
    delete withoutLabels['productNamePlural'];
    expect(parseCategory(withoutLabels).productName).toBeUndefined();
    expect(parseCategory(withoutLabels).productNamePlural).toBeUndefined();
    expect(() => parseCategory({ ...fixture, productName: '  ' })).toThrow();
    expect(() => parseCategory({ ...fixture, productNamePlural: '' })).toThrow();
  });
});

describe('M4 site initialization contract', () => {
  it('creates two isolated sites with their own category and empty primary database', async () => {
    await withTemporaryDirectory('wiki-forge-m4-init-', async (projectRoot) => {
      const categoryDirectory = join(projectRoot, 'category-fixtures');
      mkdirSync(categoryDirectory, { recursive: true });
      const firstCategoryPath = join(categoryDirectory, 'starter.json');
      const secondCategoryPath = join(categoryDirectory, 'synthetic-field-tools.json');
      writeCategory(firstCategoryPath, categoryFixture('starter-tools', 'Starter tools'));
      writeCategory(secondCategoryPath, categoryFixture('field-tools', 'Synthetic field tools'));

      await runInit({
        projectRoot,
        siteId: 'starter-catalog',
        name: 'Starter Catalog',
        categoryPath: firstCategoryPath,
      });
      await runInit({
        projectRoot,
        siteId: 'field-tools-lab',
        name: 'Field Tools Lab',
        categoryPath: secondCategoryPath,
      });

      const firstDirectory = join(projectRoot, 'sites', 'starter-catalog');
      const secondDirectory = join(projectRoot, 'sites', 'field-tools-lab');
      const firstSite = JSON.parse(
        readFileSync(join(firstDirectory, 'site.json'), 'utf8'),
      ) as SiteConfig;
      const secondSite = JSON.parse(
        readFileSync(join(secondDirectory, 'site.json'), 'utf8'),
      ) as SiteConfig;
      const firstCategory = JSON.parse(
        readFileSync(join(firstDirectory, 'category.json'), 'utf8'),
      ) as CategoryDefinition;
      const secondCategory = JSON.parse(
        readFileSync(join(secondDirectory, 'category.json'), 'utf8'),
      ) as CategoryDefinition;

      expect(firstSite.id).toBe('starter-catalog');
      expect(firstSite.name).toBe('Starter Catalog');
      expect(secondSite.id).toBe('field-tools-lab');
      expect(secondSite.name).toBe('Field Tools Lab');
      expect(parseCategory(firstCategory).id).toBe('starter-tools');
      expect(parseCategory(secondCategory).id).toBe('field-tools');

      const firstDatabasePath = join(firstDirectory, 'catalog.sqlite');
      const secondDatabasePath = join(secondDirectory, 'catalog.sqlite');
      expect(firstDatabasePath).not.toBe(secondDatabasePath);
      for (const [databasePath, siteId] of [
        [firstDatabasePath, firstSite.id],
        [secondDatabasePath, secondSite.id],
      ] as const) {
        const store = openCatalog(databasePath, siteId, { readonly: true });
        try {
          expect(store.readProducts()).toEqual([]);
        } finally {
          store.close();
        }
      }
      expect(() => openCatalog(firstDatabasePath, secondSite.id, { readonly: true })).toThrow();
    });
  });

  it('does not overwrite an existing site directory', async () => {
    await withTemporaryDirectory('wiki-forge-m4-existing-', async (projectRoot) => {
      const siteDirectory = join(projectRoot, 'sites', 'reserved-site');
      mkdirSync(siteDirectory, { recursive: true });
      writeFileSync(join(siteDirectory, 'keep.txt'), 'original content');
      const categoryPath = join(projectRoot, 'category.json');
      writeCategory(categoryPath, categoryFixture('field-tools', 'Field tools'));

      await expect(
        runInit({
          projectRoot,
          siteId: 'reserved-site',
          name: 'Replacement must not happen',
          categoryPath,
        }),
      ).rejects.toThrow();
      expect(readFileSync(join(siteDirectory, 'keep.txt'), 'utf8')).toBe('original content');
      expect(existsSync(join(siteDirectory, 'site.json'))).toBe(false);
    });
  });

  it('validates the category before leaving any site files behind', async () => {
    await withTemporaryDirectory('wiki-forge-m4-invalid-category-', async (projectRoot) => {
      const categoryPath = join(projectRoot, 'invalid-category.json');
      writeFileSync(categoryPath, JSON.stringify({ id: '../outside', schemaVersion: 1 }));

      await expect(
        runInit({
          projectRoot,
          siteId: 'invalid-category-site',
          name: 'Invalid category test',
          categoryPath,
        }),
      ).rejects.toThrow();
      expect(existsSync(join(projectRoot, 'sites', 'invalid-category-site'))).toBe(false);
    });
  });

  it('rejects a traversing site identifier without creating content outside sites', async () => {
    await withTemporaryDirectory('wiki-forge-m4-traversal-', async (projectRoot) => {
      const categoryPath = join(projectRoot, 'category.json');
      writeCategory(categoryPath, categoryFixture('field-tools', 'Field tools'));

      await expect(
        runInit({
          projectRoot,
          siteId: '../escaped-site',
          name: 'Traversal attempt',
          categoryPath,
        }),
      ).rejects.toThrow();
      expect(existsSync(join(projectRoot, 'escaped-site'))).toBe(false);
    });
  });
});
