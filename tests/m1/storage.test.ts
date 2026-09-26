import Database from 'better-sqlite3';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { openCatalog } from '../../packages/storage/src/index.js';
import type { ProductInput, StoredProduct } from '../../packages/catalog/src/types.js';
import {
  makeProduct,
  PNG_BYTES,
  sha256,
  source,
  TEST_CATEGORY,
  TEST_SITE,
  withTempDirectory,
  writeFixtureImage,
} from './helpers.js';

function findProduct(store: ReturnType<typeof openCatalog>, slug: string): StoredProduct {
  const product = store.readProducts().find(({ slug: candidate }) => candidate === slug);
  if (!product) throw new Error(`Missing stored product ${slug}`);
  return product;
}

function addFailingInsertTriggers(databasePath: string) {
  const database = new Database(databasePath);
  try {
    const tables = database
      .prepare(
        "SELECT name, sql FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'",
      )
      .all() as { name: string; sql: string | null }[];
    const writableTables = tables.filter(
      ({ sql }) => sql !== null && !sql.toUpperCase().startsWith('CREATE VIRTUAL TABLE'),
    );
    expect(writableTables.length).toBeGreaterThan(0);
    writableTables.forEach(({ name }, index) => {
      const quotedName = `"${name.replaceAll('"', '""')}"`;
      database.exec(
        `CREATE TRIGGER "m1_fail_insert_${String(index)}" BEFORE INSERT ON ${quotedName} BEGIN SELECT RAISE(ABORT, 'forced m1 insert failure'); END;`,
      );
    });
  } finally {
    database.close();
  }
}

describe('storage contract', () => {
  it('creates a site-bound catalog, stores decoded image bytes and rejects mismatched or read-only writes', async () => {
    await withTempDirectory('wiki-forge-m1-storage-site-', async (directory) => {
      const databasePath = join(directory, 'catalog.sqlite');
      writeFixtureImage(directory);
      const store = openCatalog(databasePath, TEST_SITE.id);
      let readonlyStore: ReturnType<typeof openCatalog> | undefined;
      try {
        await store.saveProduct(makeProduct(), TEST_CATEGORY, directory);
        const product = findProduct(store, 'maker-model-one');
        expect(product.images).toHaveLength(1);
        expect(Array.from(product.images[0]?.bytes ?? [])).toEqual(Array.from(PNG_BYTES));
        expect(product.images[0]?.mimeType).toBe('image/png');
        expect(product.images[0]?.width).toBe(1);
        expect(product.images[0]?.height).toBe(1);
        expect(product.images[0]?.sha256).toBe(sha256(PNG_BYTES));
        expect(product.images[0]?.source.url).toBe('https://maker.example/products/grinder/image');
        expect(product.facts['weight']?.sources[0]?.retrievedAt).toBe('2025-04-03T12:30:00.000Z');

        expect(() => openCatalog(databasePath, 'another-site')).toThrow();

        readonlyStore = openCatalog(databasePath, TEST_SITE.id, { readonly: true });
        await expect(
          readonlyStore.saveProduct(
            makeProduct({ model: 'Read-only mutation' }),
            TEST_CATEGORY,
            directory,
          ),
        ).rejects.toThrow();
        expect(findProduct(readonlyStore, 'maker-model-one').model).toBe('Model One');
      } finally {
        readonlyStore?.close();
        store.close();
      }
    });
  });

  it('replaces duplicate slugs as a whole and leaves existing rows unchanged when images are missing or corrupt', async () => {
    await withTempDirectory('wiki-forge-m1-storage-update-', async (directory) => {
      writeFixtureImage(directory);
      const store = openCatalog(join(directory, 'catalog.sqlite'), TEST_SITE.id);
      try {
        await store.saveProduct(makeProduct(), TEST_CATEGORY, directory);
        const replacement: ProductInput = {
          ...makeProduct({ model: 'Model One Revision', weight: 810 }),
          aliases: ['M1 revised'],
          facts: {
            ...makeProduct({ model: 'Model One Revision', weight: 810 }).facts,
            weight: {
              value: 810,
              unit: 'g',
              sources: [source('https://maker.example/revisions/one', 'Revised measured weight.')],
            },
          },
        };
        await store.saveProduct(replacement, TEST_CATEGORY, directory);
        const updated = findProduct(store, 'maker-model-one');
        expect(store.readProducts()).toHaveLength(1);
        expect(updated.model).toBe('Model One Revision');
        expect(updated.aliases).toEqual(['M1 revised']);
        expect(updated.facts['weight']?.value).toBe(810);
        expect(updated.facts['weight']?.sources[0]?.url).toBe(
          'https://maker.example/revisions/one',
        );

        for (const [path, contents] of [
          ['images/absent.png', undefined],
          ['images/corrupt.png', Buffer.from('not an image')],
        ] as const) {
          if (contents) writeFileSync(join(directory, path), contents);
          const before = findProduct(store, 'maker-model-one');
          const invalidImage: ProductInput = {
            ...makeProduct({ model: `Rejected ${path}`, imagePath: path }),
            slug: updated.slug,
          };
          await expect(store.saveProduct(invalidImage, TEST_CATEGORY, directory)).rejects.toThrow();
          expect(findProduct(store, 'maker-model-one')).toEqual(before);
        }
      } finally {
        store.close();
      }
    });
  });

  it('rolls back every product, fact, source and image write after an actual SQLite insert failure', async () => {
    await withTempDirectory('wiki-forge-m1-storage-rollback-', async (directory) => {
      writeFixtureImage(directory);
      const databasePath = join(directory, 'catalog.sqlite');
      const store = openCatalog(databasePath, TEST_SITE.id);
      try {
        await store.saveProduct(makeProduct(), TEST_CATEGORY, directory);
        const before = findProduct(store, 'maker-model-one');
        addFailingInsertTriggers(databasePath);
        const changed = makeProduct({ model: 'Must roll back', weight: 999 });
        await expect(store.saveProduct(changed, TEST_CATEGORY, directory)).rejects.toThrow(
          'forced m1 insert failure',
        );
        expect(findProduct(store, 'maker-model-one')).toEqual(before);
        expect(store.readProducts()).toHaveLength(1);
      } finally {
        store.close();
      }
    });
  });

  it('backs up an independently readable complete catalog without overwriting an existing target', async () => {
    await withTempDirectory('wiki-forge-m1-storage-backup-', async (directory) => {
      writeFixtureImage(directory);
      const databasePath = join(directory, 'catalog.sqlite');
      const backupPath = join(directory, 'backup.sqlite');
      const occupiedPath = join(directory, 'occupied.sqlite');
      const store = openCatalog(databasePath, TEST_SITE.id);
      let restored: ReturnType<typeof openCatalog> | undefined;
      try {
        await store.saveProduct(makeProduct(), TEST_CATEGORY, directory);
        const backupResult = await store.backup(backupPath);
        expect(backupResult).toBe(backupPath);

        restored = openCatalog(backupPath, TEST_SITE.id, { readonly: true });
        const restoredProduct = findProduct(restored, 'maker-model-one');
        expect(restored.readProducts()).toHaveLength(1);
        expect(restoredProduct.brand).toBe('Maker Works');
        expect(restoredProduct.facts).toEqual(makeProduct().facts);
        expect(restoredProduct.marketEvidence).toEqual(makeProduct().marketEvidence);
        expect(restoredProduct.availabilitySource).toEqual(makeProduct().availabilitySource);
        expect(Array.from(restoredProduct.images[0]?.bytes ?? [])).toEqual(Array.from(PNG_BYTES));
        expect(restoredProduct.images[0]?.sha256).toBe(
          createHash('sha256')
            .update(readFileSync(join(directory, 'images/grinder.png')))
            .digest('hex'),
        );
        expect(restoredProduct.images[0]?.source).toEqual(makeProduct().images[0]?.source);

        const sentinel = Buffer.from('existing backup must remain untouched');
        writeFileSync(occupiedPath, sentinel);
        await expect(store.backup(occupiedPath)).rejects.toThrow();
        expect(readFileSync(occupiedPath)).toEqual(sentinel);
      } finally {
        restored?.close();
        store.close();
      }
    });
  });
});
