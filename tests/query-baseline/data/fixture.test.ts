import Database from 'better-sqlite3';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

interface FixtureProductRecord {
  readonly id: number;
  readonly brand: string;
  readonly model: string;
  readonly aliases: string;
}

describe('synthetic fixture creation', () => {
  let directory = '';

  afterEach(() => {
    if (directory) rmSync(directory, { recursive: true, force: true });
    directory = '';
  });

  function makeDirectory() {
    directory = mkdtempSync(join(tmpdir(), 'wiki-forge-query-fixture-'));
    return directory;
  }

  it('generates deterministic ids, brand slots, models, aliases, and matching FTS entries', async () => {
    const path = join(makeDirectory(), 'fixture.sqlite');
    const { createFixture } = await import('./create-fixture.js');
    const info = createFixture(path, { rowCount: 50 });

    expect(info.path).toBe(path);
    expect(info.rowCount).toBe(50);
    expect(info.schemaVersion).toBe(1);
    expect(info.sizeBytes).toBeGreaterThan(0);

    const database = new Database(path, { readonly: true, fileMustExist: true });
    try {
      const selected = database
        .prepare(
          'SELECT id, brand, model, aliases FROM products WHERE id IN (1, 48, 49, 50) ORDER BY id',
        )
        .all() as FixtureProductRecord[];
      expect(selected.map(({ id, brand, model }) => ({ id, brand, model }))).toEqual([
        { id: 1, brand: 'Fixture Brand 00', model: 'Fixture Model 000001' },
        { id: 48, brand: 'Fixture Brand 47', model: 'Fixture Model 000048' },
        { id: 49, brand: 'Fixture Brand 00', model: 'Fixture Model 000049' },
        { id: 50, brand: 'Fixture Brand 01', model: 'Fixture Model 000050' },
      ]);
      expect(selected[0]?.aliases).toContain('fixturealias000001');
      expect(selected[1]?.aliases).toContain('fixturealias000048');
      expect(selected[2]?.aliases).toContain('fixturealias000049');
      expect(selected[3]?.aliases).toContain('fixturealias000050');
      expect(database.prepare('SELECT COUNT(*) AS count FROM products_fts').get()).toEqual({
        count: 50,
      });
    } finally {
      database.close();
    }
  });

  it('refuses to replace an existing file that is not a recognized fixture', async () => {
    const path = join(makeDirectory(), 'unknown.sqlite');
    const contents = Buffer.from('not a fixture database');
    writeFileSync(path, contents);
    const { createFixture } = await import('./create-fixture.js');

    expect(() => createFixture(path, { rowCount: 2 })).toThrow();
    expect(readFileSync(path)).toEqual(contents);
  });

  it('reuses a recognized fixture without duplicating its rows', async () => {
    const path = join(makeDirectory(), 'fixture.sqlite');
    const { createFixture } = await import('./create-fixture.js');
    const first = createFixture(path, { rowCount: 12 });
    const second = createFixture(path, { rowCount: 12 });

    expect(second.rowCount).toBe(first.rowCount);
    expect(second.sizeBytes).toBe(first.sizeBytes);
    const database = new Database(path, { readonly: true, fileMustExist: true });
    try {
      expect(database.prepare('SELECT COUNT(*) AS count FROM products').get()).toEqual({
        count: 12,
      });
    } finally {
      database.close();
    }
  });
});
