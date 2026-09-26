import Database from 'better-sqlite3';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { openCatalog } from '@wiki-forge/storage';
import type { BrandInfo, ProductInput, ProductRelations } from '@wiki-forge/catalog';
import {
  PNG_BYTES,
  makeProduct,
  source,
  TEST_CATEGORY,
  TEST_SITE,
  withTempDirectory,
  writeFixtureImage,
} from '../m1/helpers.js';
import { createSchemaV1Fixture, SCHEMA_V1_APPLICATION_ID } from './schema-v1-fixture.js';

const BRAND_INFO: BrandInfo = {
  website: 'https://legacy-maker.example',
  country: 'Japan',
  source: source('https://legacy-maker.example/about'),
};

const RELATIONS: ProductRelations = {
  series: 'heritage-line',
  family: 'hand-grinders',
  previousSlug: 'legacy-model',
  variantSlugs: ['legacy-model-black'],
  source: source('https://legacy-maker.example/history'),
};

function migrationBackupFiles(directory: string): string[] {
  const backupDirectory = join(directory, 'migration-backups');
  return existsSync(backupDirectory)
    ? readdirSync(backupDirectory).filter((name) => name.endsWith('.sqlite'))
    : [];
}

describe('M3 storage contract', () => {
  it('upgrades schema v1 and preserves a readable v1 migration backup', async () => {
    await withTempDirectory('wiki-forge-m3-upgrade-', (directory) => {
      const databasePath = join(directory, 'legacy.sqlite');
      createSchemaV1Fixture(databasePath, TEST_SITE.id);
      const store = openCatalog(databasePath, TEST_SITE.id);
      try {
        const legacy = store.readProducts().find(({ slug }) => slug === 'legacy-grinder');
        expect(legacy).toMatchObject({
          slug: 'legacy-grinder',
          brand: 'Legacy Maker',
          model: 'Legacy Grinder',
          facts: {
            weight: {
              value: 750,
              unit: 'g',
              sources: [{ url: 'https://legacy.example/weight' }],
            },
          },
          marketEvidence: { url: 'https://legacy.example/market' },
          availabilitySource: { url: 'https://legacy.example/availability' },
          images: [
            {
              mimeType: 'image/png',
              alt: 'Legacy grinder photo',
              source: { url: 'https://legacy.example/image' },
            },
          ],
        });
        expect(Array.from(legacy?.images[0]?.bytes ?? [])).toEqual(Array.from(PNG_BYTES));
      } finally {
        store.close();
      }

      const backupFiles = migrationBackupFiles(directory);
      expect(backupFiles).toHaveLength(1);
      const backup = new Database(
        join(directory, 'migration-backups', backupFiles[0] ?? 'missing.sqlite'),
        { readonly: true, fileMustExist: true },
      );
      try {
        expect(backup.pragma('user_version', { simple: true })).toBe(1);
        expect(
          backup.prepare('SELECT schema_version FROM catalog_metadata WHERE singleton = 1').get(),
        ).toEqual({ schema_version: 1 });
        expect(backup.prepare('SELECT slug FROM products').all()).toEqual([
          { slug: 'legacy-grinder' },
        ]);
        expect(backup.pragma('quick_check', { simple: true })).toBe('ok');
        expect(backup.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
      } finally {
        backup.close();
      }

      const migrated = new Database(databasePath, { readonly: true, fileMustExist: true });
      try {
        expect(migrated.pragma('user_version', { simple: true })).toBe(2);
        expect(migrated.pragma('application_id', { simple: true })).toBe(SCHEMA_V1_APPLICATION_ID);
        expect(
          migrated.prepare('SELECT schema_version FROM catalog_metadata WHERE singleton = 1').get(),
        ).toEqual({
          schema_version: 2,
        });
        expect(
          migrated
            .prepare(
              "SELECT name FROM sqlite_schema WHERE type = 'table' AND name = 'product_metadata'",
            )
            .get(),
        ).toEqual({
          name: 'product_metadata',
        });
        expect(migrated.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
      } finally {
        migrated.close();
      }
    });
  });

  it('opens schema-v1 backup data read-only and rejects writes without changing its rows', async () => {
    await withTempDirectory('wiki-forge-m3-readonly-', async (directory) => {
      const databasePath = join(directory, 'backup.sqlite');
      createSchemaV1Fixture(databasePath, TEST_SITE.id);
      const store = openCatalog(databasePath, TEST_SITE.id, { readonly: true });
      try {
        expect(store.readProducts().map(({ slug }) => slug)).toEqual(['legacy-grinder']);
        await expect(store.saveProduct(makeProduct(), TEST_CATEGORY, directory)).rejects.toThrow(
          /read-only/i,
        );
      } finally {
        store.close();
      }

      expect(migrationBackupFiles(directory)).toEqual([]);
      const database = new Database(databasePath, { readonly: true, fileMustExist: true });
      try {
        expect(database.prepare('SELECT COUNT(*) AS count FROM products').get()).toEqual({
          count: 1,
        });
        expect(database.pragma('user_version', { simple: true })).toBe(1);
      } finally {
        database.close();
      }
    });
  });

  it('does not create backups for new, read-only v2, or writable v2 catalogs', () =>
    withTempDirectory('wiki-forge-m3-no-backup-', (directory) => {
      const databasePath = join(directory, 'new.sqlite');
      const created = openCatalog(databasePath, TEST_SITE.id);
      try {
        expect(migrationBackupFiles(directory)).toEqual([]);
      } finally {
        created.close();
      }

      const readOnly = openCatalog(databasePath, TEST_SITE.id, { readonly: true });
      try {
        expect(migrationBackupFiles(directory)).toEqual([]);
      } finally {
        readOnly.close();
      }

      const writable = openCatalog(databasePath, TEST_SITE.id);
      try {
        expect(migrationBackupFiles(directory)).toEqual([]);
      } finally {
        writable.close();
      }
    }));

  it('preserves omitted metadata on re-import, clears explicit null, and replaces supplied objects whole', async () => {
    await withTempDirectory('wiki-forge-m3-metadata-', async (directory) => {
      writeFixtureImage(directory);
      const store = openCatalog(join(directory, 'catalog.sqlite'), TEST_SITE.id);
      try {
        const initial: ProductInput = {
          ...makeProduct({ slug: 'metadata-grinder' }),
          brandInfo: BRAND_INFO,
          relations: RELATIONS,
        };
        await store.saveProduct(initial, TEST_CATEGORY, directory);

        await store.saveProduct(
          makeProduct({ slug: 'metadata-grinder', model: 'Metadata Grinder Updated' }),
          TEST_CATEGORY,
          directory,
        );
        let saved = store.readProducts()[0];
        expect(saved?.brandInfo).toEqual(BRAND_INFO);
        expect(saved?.relations).toEqual(RELATIONS);
        expect(saved?.model).toBe('Metadata Grinder Updated');

        await store.saveProduct(
          {
            ...makeProduct({ slug: 'metadata-grinder' }),
            brandInfo: null,
            relations: null,
          },
          TEST_CATEGORY,
          directory,
        );
        saved = store.readProducts()[0];
        expect(saved?.brandInfo).toBeNull();
        expect(saved?.relations).toBeNull();

        const replacementBrand: BrandInfo = {
          website: 'https://replacement.example',
          country: null,
          source: source('https://replacement.example/about'),
        };
        const replacementRelations: ProductRelations = {
          series: 'new-series',
          family: null,
          previousSlug: null,
          variantSlugs: ['new-variant'],
          source: source('https://replacement.example/series'),
        };
        await store.saveProduct(
          {
            ...makeProduct({ slug: 'metadata-grinder' }),
            brandInfo: replacementBrand,
            relations: replacementRelations,
          },
          TEST_CATEGORY,
          directory,
        );
        saved = store.readProducts()[0];
        expect(saved?.brandInfo).toEqual(replacementBrand);
        expect(saved?.relations).toEqual(replacementRelations);
      } finally {
        store.close();
      }
    });
  });

  it('rejects blank country, series, and family values while accepting null', async () => {
    await withTempDirectory('wiki-forge-m3-metadata-null-', async (directory) => {
      writeFixtureImage(directory);
      const store = openCatalog(join(directory, 'catalog.sqlite'), TEST_SITE.id);
      try {
        const invalidProducts: ProductInput[] = [
          {
            ...makeProduct({ slug: 'blank-country-empty' }),
            brandInfo: { ...BRAND_INFO, country: '' },
          },
          {
            ...makeProduct({ slug: 'blank-country-space' }),
            brandInfo: { ...BRAND_INFO, country: '   ' },
          },
          {
            ...makeProduct({ slug: 'blank-series-empty' }),
            relations: { ...RELATIONS, series: '' },
          },
          {
            ...makeProduct({ slug: 'blank-series-space' }),
            relations: { ...RELATIONS, series: '   ' },
          },
          {
            ...makeProduct({ slug: 'blank-family-empty' }),
            relations: { ...RELATIONS, family: '' },
          },
          {
            ...makeProduct({ slug: 'blank-family-space' }),
            relations: { ...RELATIONS, family: '   ' },
          },
        ];
        for (const product of invalidProducts) {
          await expect(store.saveProduct(product, TEST_CATEGORY, directory)).rejects.toThrow();
        }
        expect(store.readProducts()).toEqual([]);

        const nullableMetadata: ProductInput = {
          ...makeProduct({ slug: 'nullable-metadata' }),
          brandInfo: { ...BRAND_INFO, country: null },
          relations: {
            ...RELATIONS,
            series: null,
            family: null,
            previousSlug: null,
            variantSlugs: [],
          },
        };
        await store.saveProduct(nullableMetadata, TEST_CATEGORY, directory);
        const saved = store.readProducts()[0];
        expect(saved?.brandInfo?.country).toBeNull();
        expect(saved?.relations).toMatchObject({
          series: null,
          family: null,
          previousSlug: null,
          variantSlugs: [],
        });
      } finally {
        store.close();
      }
    });
  });

  it('rejects self-referential previous relations and relation objects without a source', async () => {
    await withTempDirectory('wiki-forge-m3-relations-', async (directory) => {
      writeFixtureImage(directory);
      const store = openCatalog(join(directory, 'catalog.sqlite'), TEST_SITE.id);
      try {
        const selfReferential: ProductInput = {
          ...makeProduct({ slug: 'self-reference' }),
          relations: { ...RELATIONS, previousSlug: 'self-reference' },
        };
        await expect(
          store.saveProduct(selfReferential, TEST_CATEGORY, directory),
        ).rejects.toThrow();

        const missingSource = {
          ...RELATIONS,
          source: undefined,
        } as unknown as ProductRelations;
        const withoutSource: ProductInput = {
          ...makeProduct({ slug: 'missing-relation-source' }),
          relations: missingSource,
        };
        await expect(store.saveProduct(withoutSource, TEST_CATEGORY, directory)).rejects.toThrow();
      } finally {
        store.close();
      }
    });
  });
});
