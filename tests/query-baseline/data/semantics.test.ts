import Database from 'better-sqlite3';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { QueryCase } from '../contracts.js';
import { QUERY_CASES } from './query-cases.js';

const products = [
  {
    id: 1,
    brand: 'Kinto',
    model: 'K-1',
    aliases: 'fixturealias000001',
    weight: 700,
    inProduction: 1,
  },
  {
    id: 2,
    brand: 'Kinto',
    model: 'K-2',
    aliases: 'fixturealias000002',
    weight: 820,
    inProduction: 1,
  },
  {
    id: 3,
    brand: 'Kinto',
    model: 'K-Old',
    aliases: 'fixturealias000003',
    weight: 820,
    inProduction: 0,
  },
  {
    id: 4,
    brand: 'Kinto',
    model: 'K-Heavy',
    aliases: 'fixturealias000004',
    weight: 1200,
    inProduction: 1,
  },
  {
    id: 5,
    brand: 'Brewlab',
    model: 'B-1',
    aliases: 'fixturealias000005',
    weight: 750,
    inProduction: 1,
  },
  {
    id: 6,
    brand: 'Kinto',
    model: 'K-Tie',
    aliases: 'fixturealias000006',
    weight: 700,
    inProduction: 1,
  },
  {
    id: 7,
    brand: 'Kinto',
    model: 'K-Upper',
    aliases: 'fixturealias000007',
    weight: 1000,
    inProduction: 1,
  },
] as const;

describe('native query semantics on a hand-calculable database', () => {
  let directory = '';
  let databasePath = '';

  beforeAll(() => {
    directory = mkdtempSync(join(tmpdir(), 'wiki-forge-query-semantics-'));
    databasePath = join(directory, 'semantic.sqlite');
    const database = new Database(databasePath);
    database.exec(`
      CREATE TABLE products (
        id INTEGER PRIMARY KEY,
        brand TEXT NOT NULL,
        model TEXT NOT NULL,
        aliases TEXT NOT NULL,
        weight_g INTEGER NOT NULL,
        in_production INTEGER NOT NULL,
        description TEXT NOT NULL
      );
      CREATE VIRTUAL TABLE products_fts USING fts5(model, aliases, description);
    `);
    const insertProduct = database.prepare(
      'INSERT INTO products (id, brand, model, aliases, weight_g, in_production, description) VALUES (?, ?, ?, ?, ?, ?, ?)',
    );
    const insertFts = database.prepare(
      'INSERT INTO products_fts (rowid, model, aliases, description) VALUES (?, ?, ?, ?)',
    );
    for (const product of products) {
      insertProduct.run(
        product.id,
        product.brand,
        product.model,
        product.aliases,
        product.weight,
        product.inProduction,
        `Synthetic record ${String(product.id)}`,
      );
      insertFts.run(
        product.id,
        product.model,
        product.aliases,
        `Synthetic record ${String(product.id)}`,
      );
    }
    database.close();
  });

  afterAll(() => {
    if (directory) rmSync(directory, { recursive: true, force: true });
  });

  async function execute(name: string, bindings: QueryCase['bindings']) {
    const queryCase = QUERY_CASES.find((candidate) => candidate.name === name);
    if (!queryCase) throw new Error(`Unknown query case: ${name}`);
    const { executeNativeQuery } = await import('../data/native-query.js');
    return executeNativeQuery(databasePath, { ...queryCase, bindings });
  }

  it('filters by brand and inclusive weight range while excluding discontinued products', async () => {
    const result = await execute('brand, inclusive weight range, and in-production filter', [
      'Kinto',
      700,
      900,
      1,
      10,
    ]);

    expect(result.columns).toEqual(['id', 'brand', 'model', 'weight_g']);
    expect(result.rows).toEqual([
      [1, 'Kinto', 'K-1', 700],
      [6, 'Kinto', 'K-Tie', 700],
      [2, 'Kinto', 'K-2', 820],
    ]);
  });

  it('counts the filtered set and computes in-production brand facet counts', async () => {
    const filtered = await execute('count matching brand, weight range, and production status', [
      'Kinto',
      700,
      900,
      1,
    ]);
    expect(filtered.columns).toEqual(['count']);
    expect(filtered.rows).toEqual([[3]]);

    const facets = await execute('in-production brand facets', [1]);
    expect(facets.columns).toEqual(['brand', 'count']);
    expect(facets.rows).toEqual([
      ['Brewlab', 1],
      ['Kinto', 5],
    ]);
  });

  it('sorts ties deterministically and returns the correct later page', async () => {
    const firstPage = await execute('first page ordered by weight', [3, 0]);
    const secondPage = await execute('second page ordered by weight', [3, 3]);

    expect(firstPage.columns).toEqual(['id', 'brand', 'model', 'weight_g']);
    expect(secondPage.columns).toEqual(['id', 'brand', 'model', 'weight_g']);
    expect(firstPage.rows).toEqual([
      [1, 'Kinto', 'K-1', 700],
      [6, 'Kinto', 'K-Tie', 700],
      [5, 'Brewlab', 'B-1', 750],
    ]);
    expect(secondPage.rows).toEqual([
      [2, 'Kinto', 'K-2', 820],
      [3, 'Kinto', 'K-Old', 820],
      [7, 'Kinto', 'K-Upper', 1000],
    ]);
  });

  it('matches a unique alias through FTS and returns an empty result for an unknown alias', async () => {
    const matching = await execute('unique alias full-text lookup', ['fixturealias000006']);
    expect(matching.columns).toEqual(['id', 'model']);
    expect(matching.rows).toEqual([[6, 'K-Tie']]);

    const empty = await execute('unique alias full-text lookup', ['unknownfixturealias999999']);
    expect(empty.columns).toEqual(['id', 'model']);
    expect(empty.rows).toEqual([]);
  });

  it('treats SQL-looking input as a bound value, not executable SQL', async () => {
    const result = await execute('brand, inclusive weight range, and in-production filter', [
      "Kinto' OR 1=1 --",
      700,
      900,
      1,
      10,
    ]);
    expect(result.rows).toEqual([]);
  });
});
