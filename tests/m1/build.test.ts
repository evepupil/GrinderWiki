import Database from 'better-sqlite3';
import { createRequire } from 'node:module';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { prepareSite, openPreparedSite } from '../../packages/build/src/index.js';
import { openCatalog } from '../../packages/storage/src/index.js';
import type { CatalogQuery, StoredProduct } from '../../packages/catalog/src/types.js';
import {
  expectDefined,
  makeProduct,
  TEST_CATEGORY,
  TEST_SITE,
  withTempDirectory,
  writeFixtureImage,
} from './helpers.js';

const buildRequire = createRequire(new URL('../../packages/build/package.json', import.meta.url));
const sharp = buildRequire('sharp') as (input: Buffer) => {
  metadata: () => Promise<{ format?: string; width?: number; height?: number }>;
};

function jsonFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    return entry.isDirectory() ? jsonFiles(path) : entry.name.endsWith('.json') ? [path] : [];
  });
}

function publicFile(publicDirectory: string, url: string): string {
  return join(publicDirectory, url.replace(/^(\.\/|\/)+/, ''));
}

function publicationQuery(
  page: number,
  pageSize: number,
  includeDiscontinued = false,
): CatalogQuery {
  return {
    brands: [],
    includeDiscontinued,
    sortKey: 'release_year',
    direction: 'desc',
    page,
    pageSize,
  };
}

async function writeInputDatabase(directory: string) {
  writeFixtureImage(directory);
  const store = openCatalog(join(directory, 'source.sqlite'), TEST_SITE.id);
  try {
    const rows = [
      makeProduct({ slug: 'morrow-24', brand: 'Morrow', model: 'M-24', year: 2024, weight: 700 }),
      makeProduct({ slug: 'aster-24', brand: 'Aster', model: 'A-24', year: 2024, weight: 710 }),
      makeProduct({ slug: 'morrow-22', brand: 'Morrow', model: 'M-22', year: 2022, weight: 720 }),
      makeProduct({ slug: 'beryl-20', brand: 'Beryl', model: 'B-20', year: 2020, weight: 730 }),
      makeProduct({ slug: 'aster-18', brand: 'Aster', model: 'A-18', year: 2018, weight: 740 }),
      makeProduct({
        slug: 'discontinued-19',
        brand: 'Old Mill',
        model: 'Retired 19',
        year: 2019,
        availability: 'discontinued',
        weight: 750,
      }),
    ];
    for (const product of rows) await store.saveProduct(product, TEST_CATEGORY, directory);
    return store.readProducts();
  } finally {
    store.close();
  }
}

function readJson(path: string): Record<string, unknown> {
  return JSON.parse(readFileSync(path, 'utf8')) as Record<string, unknown>;
}

describe('build contract', () => {
  it('prepares only publishable products, keeps private data out of public JSON, emits readable images and a read-only query catalog', async () => {
    await withTempDirectory('wiki-forge-m1-build-', async (directory) => {
      const storedProducts = await writeInputDatabase(directory);
      const incompleteSource = expectDefined(storedProducts[0]);
      const incomplete: StoredProduct = {
        ...incompleteSource,
        slug: 'insufficient-evidence',
        facts: { drive_type: expectDefined(incompleteSource.facts['drive_type']) },
        images: [],
        unresolvedFacts: [],
      };
      const outputDirectory = join(directory, 'prepared');
      const manifest = await prepareSite({
        site: TEST_SITE,
        category: TEST_CATEGORY,
        products: [...storedProducts, incomplete],
        outputDirectory,
      });

      expect(manifest.productCount).toBe(6);
      expect(manifest.brands).toEqual(['Aster', 'Beryl', 'Morrow', 'Old Mill']);
      const rejected = manifest.rejected.find(({ slug }) => slug === 'insufficient-evidence');
      expect(rejected).toBeDefined();
      expect(rejected?.reasons.length).toBeGreaterThan(0);
      expect(rejected?.reasons.join(' ').toLowerCase()).toMatch(/image|fact|weight|power|rpm/);

      const publicDirectory = join(outputDirectory, 'public');
      const serializedPublicJson = jsonFiles(publicDirectory)
        .map((path) => JSON.stringify(readJson(path)))
        .join('\n');
      expect(serializedPublicJson).not.toMatch(/"path"\s*:|"bytes"\s*:|"unresolvedFacts"\s*:/);

      for (const slug of [
        'morrow-24',
        'aster-24',
        'morrow-22',
        'beryl-20',
        'aster-18',
        'discontinued-19',
      ]) {
        const document = readJson(join(publicDirectory, 'data', 'products', `${slug}.json`));
        expect(document['slug']).toBe(slug);
      }
      const firstPublicProduct = readJson(
        join(publicDirectory, 'data', 'products', 'morrow-24.json'),
      );
      const images = firstPublicProduct['images'] as Record<string, unknown>[];
      expect(images.length).toBeGreaterThan(0);
      for (const image of images) {
        for (const field of ['url', 'thumbnailUrl']) {
          const url = image[field];
          expect(typeof url).toBe('string');
          const filePath = publicFile(publicDirectory, url as string);
          expect(existsSync(filePath)).toBe(true);
          const metadata = await sharp(readFileSync(filePath)).metadata();
          expect(metadata.format).toBe('webp');
          expect(metadata.width).toBeGreaterThan(0);
          expect(metadata.height).toBeGreaterThan(0);
          expect(metadata.width).toBe(image['width']);
          expect(metadata.height).toBe(image['height']);
        }
      }

      const databasePath = publicFile(publicDirectory, manifest.databaseUrl);
      expect(existsSync(databasePath)).toBe(true);
      const queryDatabase = new Database(databasePath, { readonly: true, fileMustExist: true });
      try {
        expect(queryDatabase.readonly).toBe(true);
        expect(() => queryDatabase.exec('CREATE TABLE m1_write_probe (id INTEGER)')).toThrow();
        const row = queryDatabase.prepare('SELECT COUNT(*) AS count FROM products').get() as {
          count: number;
        };
        expect(row.count).toBe(6);
      } finally {
        queryDatabase.close();
      }

      const reader = openPreparedSite(outputDirectory);
      try {
        const listed = reader.listProducts();
        expect(listed).toHaveLength(6);
        expect(listed.map(({ slug }) => slug).sort()).toEqual(
          ['aster-18', 'aster-24', 'beryl-20', 'discontinued-19', 'morrow-22', 'morrow-24'].sort(),
        );
        const firstPage = reader.query(publicationQuery(1, 6));
        const secondPage = reader.query(publicationQuery(2, 6));
        expect(firstPage.products.map(({ slug }) => slug)).toEqual([
          'aster-24',
          'morrow-24',
          'morrow-22',
          'beryl-20',
          'aster-18',
        ]);
        expect(secondPage.products).toEqual(firstPage.products);
        expect(secondPage.page).toBe(1);
        expect(firstPage.total).toBe(5);
        expect(secondPage.total).toBe(5);
        expect(firstPage.total).toBe(firstPage.products.length);
        const includingDiscontinued = reader.query(publicationQuery(1, 12, true));
        expect(includingDiscontinued.products.map(({ slug }) => slug)).toContain('discontinued-19');
        expect(includingDiscontinued.total).toBe(6);
      } finally {
        reader.close();
      }
    });
  });

  it('changes the public catalog content address when published facts change', async () => {
    await withTempDirectory('wiki-forge-m1-build-address-', async (directory) => {
      const storedProducts = await writeInputDatabase(directory);
      const firstOutput = join(directory, 'prepared-a');
      const secondOutput = join(directory, 'prepared-b');
      const firstManifest = await prepareSite({
        site: TEST_SITE,
        category: TEST_CATEGORY,
        products: storedProducts,
        outputDirectory: firstOutput,
      });

      const changedProducts = storedProducts.map((product) => {
        if (product.slug !== 'morrow-24') return product;
        return {
          ...product,
          facts: {
            ...product.facts,
            weight: {
              ...expectDefined(product.facts['weight']),
              value: 777,
            },
          },
        };
      });
      const secondManifest = await prepareSite({
        site: TEST_SITE,
        category: TEST_CATEGORY,
        products: changedProducts,
        outputDirectory: secondOutput,
      });
      expect(secondManifest.databaseUrl).not.toBe(firstManifest.databaseUrl);
    });
  });

  it('fails when every product fails publication checks', async () => {
    await withTempDirectory('wiki-forge-m1-build-empty-', async (directory) => {
      const storedProducts = await writeInputDatabase(directory);
      const sourceProduct = expectDefined(storedProducts[0]);
      const incomplete: StoredProduct = {
        ...sourceProduct,
        slug: 'not-publishable',
        facts: {},
        images: [],
        unresolvedFacts: [],
      };
      const error = prepareSite({
        site: TEST_SITE,
        category: TEST_CATEGORY,
        products: [incomplete],
        outputDirectory: join(directory, 'prepared-empty'),
      });
      await expect(error).rejects.toThrow();
    });
  });
});
