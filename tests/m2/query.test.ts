import type Database from 'better-sqlite3';
import { describe, expect, it } from 'vitest';
import * as catalog from '../../packages/catalog/src/index.js';
import {
  createQueryPlans,
  normalizeQuery,
  queryFromSearch,
  queryToSearch,
} from '../../packages/catalog/src/index.js';
import type { CatalogQuery, FacetPlan, SqlPlan } from '../../packages/catalog/src/types.js';
import { M2_CATEGORY, withPublicM2Catalog } from './fixtures.js';

const BASE_QUERY: CatalogQuery = {
  brands: [],
  includeDiscontinued: false,
  sortKey: 'release_year',
  direction: 'desc',
  page: 1,
  pageSize: 48,
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isBindings(value: unknown): value is readonly (string | number | null)[] {
  return (
    Array.isArray(value) &&
    value.every(
      (binding: unknown) =>
        binding === null || typeof binding === 'string' || typeof binding === 'number',
    )
  );
}

function readSlugs(database: Database.Database, plan: SqlPlan): string[] {
  const rows: unknown[] = database.prepare(plan.sql).all(...plan.bindings);
  return rows.map((row: unknown) => {
    if (!isRecord(row) || typeof row['document'] !== 'string') {
      throw new Error('Public product query returned an invalid document');
    }
    const document: unknown = JSON.parse(row['document']);
    if (!isRecord(document) || typeof document['slug'] !== 'string') {
      throw new Error('Public product document has no slug');
    }
    return document['slug'];
  });
}

function publicFacetPlans(query: CatalogQuery): FacetPlan[] {
  const operation: unknown = Reflect.get(catalog, 'createFacetPlans');
  if (typeof operation !== 'function') {
    throw new Error('Catalog public index does not export createFacetPlans');
  }
  const result: unknown = Reflect.apply(operation, catalog, [
    query,
    M2_CATEGORY,
    ['Aster', 'Beryl', 'Dover', 'Morrow'],
  ]);
  if (!Array.isArray(result)) throw new Error('Catalog returned invalid facet plans');
  return result.map((item: unknown) => {
    if (!isRecord(item)) throw new Error('Catalog returned an invalid facet plan');
    const key = item['key'];
    const name = item['name'];
    const sql = item['sql'];
    const bindings = item['bindings'];
    if (
      typeof key !== 'string' ||
      typeof name !== 'string' ||
      typeof sql !== 'string' ||
      !isBindings(bindings)
    ) {
      throw new Error('Catalog returned an invalid facet plan');
    }
    return { key, name, sql, bindings };
  });
}

function executeQuery(database: Database.Database, query: CatalogQuery) {
  const plans = createQueryPlans(query, M2_CATEGORY);
  const slugs = readSlugs(database, plans.products);
  const countRow: unknown = database.prepare(plans.count.sql).get(...plans.count.bindings);
  if (!isRecord(countRow) || typeof countRow['total'] !== 'number') {
    throw new Error('Public count query returned an invalid total');
  }
  return { slugs, total: countRow['total'] };
}

function facetCounts(database: Database.Database, plans: readonly FacetPlan[], key: string) {
  const plan = plans.find((candidate) => candidate.key === key);
  if (plan === undefined) throw new Error(`Missing facet plan for ${key}`);
  const rows: unknown[] = database.prepare(plan.sql).all(...plan.bindings);
  const counts: Record<string, number> = {};
  for (const row of rows) {
    if (!isRecord(row) || typeof row['value'] !== 'string' || typeof row['total'] !== 'number') {
      throw new Error(`Facet plan for ${key} returned an invalid row`);
    }
    counts[row['value']] = row['total'];
  }
  return counts;
}

describe('M2 query contract', () => {
  it('normalizes search length and whitespace, ranges, options, flags, unknown keys, and UI-only URL state', () => {
    const longSearch = `  CAFE   ${'x'.repeat(150)}  `;
    const normalized = normalizeQuery(
      {
        ...BASE_QUERY,
        search: longSearch,
        ranges: {
          weight: { min: 100, max: 700 },
          release_year: { min: 2020.5 },
          power: { min: 700, max: 100 },
          unknown_key: { min: 1 },
        },
        selections: {
          brew_methods: ['filter', 'espresso', 'filter', 'unknown'],
          weight: ['500'],
        },
        flags: { stepless: false, unknown_key: true },
      },
      M2_CATEGORY,
    );

    expect(normalized.search).toBe(`CAFE ${'x'.repeat(115)}`);
    expect(normalized.ranges).toEqual({ weight: { min: 100, max: 700 } });
    expect(normalized.selections).toEqual({ brew_methods: ['espresso', 'filter'] });
    expect(normalized.flags).toEqual({ stepless: false });

    const restored = queryFromSearch(
      '?q=%20%20Range%20%20Duo%20&min.weight=400&max.weight=800&min.release_year=2020.5&option.brew_methods=filter&option.brew_methods=espresso&option.weight=500&flag.stepless=0&flag.unknown_key=1&columns=weight%2Crpm&compare=range-60-70',
      M2_CATEGORY,
    );
    expect(restored).toMatchObject({
      search: 'Range Duo',
      ranges: { weight: { min: 400, max: 800 } },
      selections: { brew_methods: ['espresso', 'filter'] },
      flags: { stepless: false },
    });
    expect(restored).not.toHaveProperty('columns');
    expect(restored).not.toHaveProperty('compare');
    expect(queryFromSearch('?flag.stepless=1', M2_CATEGORY).flags).toEqual({ stepless: true });

    const withUiState = {
      ...restored,
      columns: ['weight', 'rpm'],
      compare: ['range-60-70'],
    };
    const serialized = queryToSearch(withUiState);
    expect(serialized).not.toContain('columns=');
    expect(serialized).not.toContain('compare=');
    expect(queryFromSearch(serialized, M2_CATEGORY)).toMatchObject(restored);
  });

  it('executes normalized-name search against the generated public catalog', async () => {
    await withPublicM2Catalog((database) => {
      const result = executeQuery(database, {
        ...BASE_QUERY,
        search: '  CAFE   BURR 64  ',
      });
      expect(result.slugs).toEqual(['cafe-burr-64']);
      expect(result.total).toBe(1);
    });
  });

  it('uses inclusive range intersection and keeps the count query identical to the product set', async () => {
    await withPublicM2Catalog((database) => {
      const result = executeQuery(database, {
        ...BASE_QUERY,
        ranges: { burr_diameter: { min: 70, max: 75 } },
      });
      expect(result.slugs.sort()).toEqual(['hand-75', 'range-60-70']);
      expect(result.total).toBe(2);
      expect(result.total).toBe(result.slugs.length);
    });
  });

  it('applies OR within a multiselect field and AND across fields', async () => {
    await withPublicM2Catalog((database) => {
      const union = executeQuery(database, {
        ...BASE_QUERY,
        selections: { brew_methods: ['espresso', 'filter'] },
      });
      expect(union.slugs.sort()).toEqual([
        'cafe-burr-64',
        'espresso-compact',
        'hand-75',
        'missing-flag',
        'range-60-70',
      ]);
      expect(union.total).toBe(5);

      const intersection = executeQuery(database, {
        ...BASE_QUERY,
        selections: {
          brew_methods: ['espresso', 'filter'],
          drive_type: ['electric'],
        },
      });
      expect(intersection.slugs.sort()).toEqual([
        'cafe-burr-64',
        'espresso-compact',
        'range-60-70',
      ]);
      expect(intersection.total).toBe(3);
      expect(intersection.total).toBe(intersection.slugs.length);
    });
  });

  it('handles both boolean values and does not equate a missing parameter with false', async () => {
    await withPublicM2Catalog((database) => {
      const falseResult = executeQuery(database, { ...BASE_QUERY, flags: { stepless: false } });
      expect(falseResult.slugs.sort()).toEqual(['hand-75', 'pour-over-range', 'range-60-70']);
      expect(falseResult.total).toBe(3);

      const trueResult = executeQuery(database, { ...BASE_QUERY, flags: { stepless: true } });
      expect(trueResult.slugs.sort()).toEqual(['cafe-burr-64', 'espresso-compact']);
      expect(trueResult.total).toBe(2);
    });
  });

  it('computes facets without their own selected field while retaining other filters', async () => {
    await withPublicM2Catalog((database) => {
      const plans = publicFacetPlans({
        ...BASE_QUERY,
        selections: { drive_type: ['electric'], brew_methods: ['espresso'] },
      });
      const methods = facetCounts(database, plans, 'brew_methods');
      expect(methods).toEqual({ espresso: 2, filter: 2 });
    });
  });

  it('binds hostile search text and treats FTS quotes as text rather than syntax errors', async () => {
    await withPublicM2Catalog((database) => {
      const injection = '" OR 1=1 -- *';
      const searchPlans = createQueryPlans({ ...BASE_QUERY, search: injection }, M2_CATEGORY);
      expect(searchPlans.products.sql).not.toContain(injection);
      expect(
        searchPlans.products.bindings.some(
          (binding) => typeof binding === 'string' && binding.toLowerCase().includes('or'),
        ),
      ).toBe(true);
      expect(() =>
        database.prepare(searchPlans.products.sql).all(...searchPlans.products.bindings),
      ).not.toThrow();
      expect(readSlugs(database, searchPlans.products)).toEqual([]);
      expect(executeQuery(database, { ...BASE_QUERY, search: injection }).total).toBe(0);

      const brandPlans = createQueryPlans({ ...BASE_QUERY, brands: [injection] }, M2_CATEGORY);
      expect(brandPlans.products.sql).not.toContain(injection);
      expect(brandPlans.products.bindings).toContain(injection);
      expect(executeQuery(database, { ...BASE_QUERY, brands: [injection] }).total).toBe(0);
    });
  });
});
