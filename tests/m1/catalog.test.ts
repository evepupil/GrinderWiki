import Database from 'better-sqlite3';
import { describe, expect, it } from 'vitest';
import {
  createQueryPlans,
  defaultQuery,
  formatFact,
  normalizeQuery,
  parseProduct,
  parseSite,
  publicationIssues,
  queryFromSearch,
  queryToSearch,
} from '../../packages/catalog/src/index.js';
import type { CatalogQueryPlans, ProductInput } from '../../packages/catalog/src/types.js';
import {
  expectDefined,
  makeProduct,
  source,
  TEST_CATEGORY,
  TEST_SITE,
  withTempDirectory,
} from './helpers.js';

function invalidProduct(input: unknown, field?: string) {
  try {
    parseProduct(input, TEST_CATEGORY);
  } catch (error) {
    if (field) expect(String(error)).toContain(field);
    return;
  }
  throw new Error('Expected product input to be rejected');
}

interface SqlProduct {
  readonly slug: string;
  readonly brand: string;
  readonly model: string;
  readonly availability: 'available' | 'discontinued';
  readonly burr: number | { readonly min: number; readonly max: number } | null;
}

const SQL_PRODUCTS: readonly SqlProduct[] = [
  { slug: 'morrow-one', brand: 'Morrow', model: 'M-1', availability: 'available', burr: 64 },
  {
    slug: 'aster-two',
    brand: 'Aster',
    model: 'A-2',
    availability: 'available',
    burr: { min: 64, max: 83 },
  },
  { slug: 'morrow-old', brand: 'Morrow', model: 'M-Old', availability: 'discontinued', burr: 64 },
  { slug: 'morrow-missing', brand: 'Morrow', model: 'M-3', availability: 'available', burr: null },
  { slug: 'aster-one', brand: 'Aster', model: 'A-1', availability: 'available', burr: 54 },
  {
    slug: 'beryl-range',
    brand: 'Beryl',
    model: 'B-1',
    availability: 'available',
    burr: { min: 48, max: 58 },
  },
  { slug: 'morrow-zero', brand: 'Morrow', model: 'M-0', availability: 'available', burr: 64 },
];

function createPublicQueryDatabase(databasePath: string) {
  const database = new Database(databasePath);
  database.exec(`
    CREATE TABLE products (
      slug TEXT PRIMARY KEY,
      brand TEXT NOT NULL,
      model TEXT NOT NULL,
      availability TEXT NOT NULL,
      document TEXT NOT NULL
    );
    CREATE TABLE parameters (
      product_slug TEXT NOT NULL,
      key TEXT NOT NULL,
      number_value REAL,
      range_min REAL,
      range_max REAL,
      text_value TEXT,
      PRIMARY KEY (product_slug, key),
      FOREIGN KEY (product_slug) REFERENCES products(slug)
    );
    CREATE INDEX products_brand_availability_idx
      ON products(brand, availability);
    CREATE INDEX products_lookup_idx
      ON products(slug, availability, brand, model);
    CREATE INDEX products_availability_brand_idx
      ON products(availability, brand, slug, model);
    CREATE INDEX products_brand_lookup_idx
      ON products(brand, availability, slug, model);
    CREATE INDEX parameters_sort_value_product_idx
      ON parameters(key, COALESCE(number_value, range_min), product_slug);
    CREATE INDEX parameters_bounds_idx
      ON parameters(key, COALESCE(range_max, number_value), COALESCE(range_min, number_value), product_slug);
    CREATE INDEX parameters_product_key_values_idx
      ON parameters(product_slug, key, number_value, range_min, range_max);
  `);
  const insertProduct = database.prepare(
    'INSERT INTO products (slug, brand, model, availability, document) VALUES (?, ?, ?, ?, ?)',
  );
  const insertParameter = database.prepare(
    'INSERT INTO parameters (product_slug, key, number_value, range_min, range_max, text_value) VALUES (?, ?, ?, ?, ?, ?)',
  );
  for (const product of SQL_PRODUCTS) {
    insertProduct.run(
      product.slug,
      product.brand,
      product.model,
      product.availability,
      JSON.stringify({ ...product, aliases: [], images: [], facts: {} }),
    );
    if (product.burr !== null) {
      if (typeof product.burr === 'number') {
        insertParameter.run(product.slug, 'burr_diameter', product.burr, null, null, null);
      } else {
        insertParameter.run(
          product.slug,
          'burr_diameter',
          null,
          product.burr.min,
          product.burr.max,
          null,
        );
      }
    }
  }
  return database;
}

function executeProducts(database: Database.Database, plans: CatalogQueryPlans) {
  return database.prepare(plans.products.sql).all(...plans.products.bindings);
}

function slugsFromRows(rows: unknown[]): string[] {
  return rows.map((row) => {
    if (typeof row !== 'object' || row === null) throw new Error('Expected a public product row');
    const record = row as Record<string, unknown>;
    if (typeof record['slug'] === 'string') return record['slug'];
    if (typeof record['document'] === 'string') {
      const document = JSON.parse(record['document']) as { slug?: unknown };
      if (typeof document.slug === 'string') return document.slug;
    }
    throw new Error('Expected a product slug in the SQL result');
  });
}

function executeCount(database: Database.Database, plans: CatalogQueryPlans) {
  const row = database.prepare(plans.count.sql).get(...plans.count.bindings) as
    Record<string, number> | undefined;
  return row ? Number(Object.values(row)[0]) : 0;
}

describe('catalog contract', () => {
  it('parses a complete sourced product and reports no publication issues', () => {
    const site = parseSite(TEST_SITE);
    expect(site.id).toBe(TEST_SITE.id);

    const product = parseProduct(makeProduct(), TEST_CATEGORY);
    expect(product.facts['burr_diameter']?.sources[0]?.retrievedAt).toBe(
      '2025-04-03T12:30:00.000Z',
    );
    expect(publicationIssues(product, TEST_CATEGORY)).toEqual([]);
  });

  it('rejects missing evidence, unsafe URLs, invalid dates, unknown fields, and unsupported units', () => {
    const base = makeProduct();

    invalidProduct(
      {
        ...base,
        facts: { ...base.facts, power: { ...expectDefined(base.facts['power']), sources: [] } },
      },
      'power',
    );
    invalidProduct(
      {
        ...base,
        facts: {
          ...base.facts,
          burr_diameter: { ...expectDefined(base.facts['burr_diameter']), unit: 'in' },
        },
      },
      'burr_diameter',
    );
    invalidProduct({ ...base, unexpected: true }, 'unexpected');
    invalidProduct(
      {
        ...base,
        marketEvidence: { ...source(), url: 'file:///tmp/not-a-source' },
      },
      'marketEvidence',
    );
    invalidProduct(
      {
        ...base,
        facts: {
          ...base.facts,
          weight: {
            ...expectDefined(base.facts['weight']),
            sources: [{ ...source(), retrievedAt: '2025-02-30T12:00:00.000Z' }],
          },
        },
      },
      'weight',
    );
    invalidProduct(
      {
        ...base,
        officialUrl: 'javascript:alert(1)',
      },
      'officialUrl',
    );
    invalidProduct(
      {
        ...base,
        facts: {
          ...base.facts,
          burr_diameter: {
            ...expectDefined(base.facts['burr_diameter']),
            value: { min: 83, max: 64 },
          },
        },
      },
      'burr_diameter',
    );
    invalidProduct(
      {
        ...base,
        availabilitySource: null,
      },
      'availabilitySource',
    );
  });

  it('does not publish a conflicted fact alongside its unresolved candidates', () => {
    const product = makeProduct();
    const conflicted: ProductInput = {
      ...product,
      unresolvedFacts: [
        {
          key: 'weight',
          candidates: [
            expectDefined(product.facts['weight']),
            {
              ...expectDefined(product.facts['weight']),
              value: 760,
              sources: [source(undefined, 'Conflicting source')],
            },
          ],
        },
      ],
    };
    invalidProduct(conflicted, 'unresolvedFacts');
  });

  it('reports missing publication fields and formats missing, converted, ranged, and tiny values', () => {
    const product = makeProduct();
    const incomplete: ProductInput = {
      ...product,
      facts: Object.fromEntries(
        Object.entries(product.facts).filter(([key]) => key !== 'power' && key !== 'weight'),
      ),
      images: [],
    };
    const issues = publicationIssues(incomplete, TEST_CATEGORY);
    expect(issues.length).toBeGreaterThan(0);
    expect(issues.join(' ').toLowerCase()).toMatch(/power|weight|image|fact/);

    const numberDefinition = expectDefined(
      TEST_CATEGORY.parameters.find(({ key }) => key === 'weight'),
    );
    const missing = formatFact(undefined, numberDefinition);
    expect(missing.primary).toBe('—');

    const pounds = formatFact({ value: 700, unit: 'g', sources: [source()] }, numberDefinition);
    const convertedPounds = Number(
      expectDefined(/[0-9]+(?:\.[0-9]+)?/.exec(pounds.primary) ?? undefined)[0],
    );
    expect(convertedPounds).toBeCloseTo(1.54, 1);
    expect(pounds.secondary).toContain('700');

    const range = formatFact(
      { value: { min: 700, max: 900 }, unit: 'g', sources: [source()] },
      numberDefinition,
    );
    expect(range.primary).not.toBe(String((700 + 900) / 2));
    expect(range.primary).toContain('1.');
    expect(range.secondary).toContain('700');
    expect(range.secondary).toContain('900');

    const tiny = parseProduct(
      {
        ...product,
        facts: {
          ...product.facts,
          rpm: { value: 0.001, unit: 'rpm', sources: [source()] },
        },
      },
      TEST_CATEGORY,
    );
    expect(tiny.facts['rpm']?.value).toBe(0.001);
    const rpmDefinition = expectDefined(TEST_CATEGORY.parameters.find(({ key }) => key === 'rpm'));
    expect(formatFact(expectDefined(tiny.facts['rpm']), rpmDefinition).primary).not.toBe('0 rpm');
  });

  it('normalizes query URLs, deduplicates brands, enforces paging bounds, and whitelists sort fields', () => {
    expect(defaultQuery()).toMatchObject({
      brands: [],
      includeDiscontinued: false,
      sortKey: 'release_year',
      direction: 'desc',
      page: 1,
      pageSize: 12,
    });

    const brands = Array.from({ length: 65 }, (_, index) => `Brand ${String(index)}`);
    const normalized = normalizeQuery(
      {
        brands: ['Aster', 'Morrow', 'Aster', ...brands],
        includeDiscontinued: true,
        sortKey: 'burr_diameter',
        direction: 'asc',
        page: 3,
        pageSize: 99,
      },
      TEST_CATEGORY,
    );
    expect(normalized.brands.slice(0, 2)).toEqual(['Aster', 'Morrow']);
    expect(new Set(normalized.brands).size).toBe(normalized.brands.length);
    expect(normalized.brands).toHaveLength(64);
    expect(normalized.page).toBe(3);
    expect(normalized.pageSize).toBe(48);

    const serialized = queryToSearch(normalized);
    const restored = queryFromSearch(serialized, TEST_CATEGORY);
    expect(restored).toEqual(normalized);
    expect(queryToSearch(restored)).toBe(serialized);

    expect(
      normalizeQuery(
        {
          brands: [],
          includeDiscontinued: false,
          sortKey: 'unknown_column',
          direction: 'asc',
          page: 1,
          pageSize: 12,
        },
        TEST_CATEGORY,
      ).sortKey,
    ).toBe('release_year');
    for (const page of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(
        normalizeQuery(
          {
            brands: [],
            includeDiscontinued: false,
            sortKey: 'release_year',
            direction: 'desc',
            page,
            pageSize: 12,
          },
          TEST_CATEGORY,
        ).page,
      ).toBe(1);
    }
  });

  it('executes hand-calculated SQL plans for brands, availability, ranges, missing values, stable paging, counts, and bound input', async () => {
    await withTempDirectory('wiki-forge-m1-catalog-', (directory) => {
      const database = createPublicQueryDatabase(`${directory}/catalog.sqlite`);
      try {
        const brandsQuery = normalizeQuery(
          {
            brands: ['Morrow', 'Aster'],
            includeDiscontinued: false,
            sortKey: 'release_year',
            direction: 'desc',
            page: 1,
            pageSize: 12,
          },
          TEST_CATEGORY,
        );
        const brandsPlans = createQueryPlans(brandsQuery, TEST_CATEGORY);
        const brandSlugs = slugsFromRows(executeProducts(database, brandsPlans));
        expect(brandSlugs).toHaveLength(5);
        expect(brandSlugs).not.toContain('morrow-old');
        expect(new Set(brandSlugs)).toEqual(
          new Set(['morrow-one', 'aster-two', 'morrow-missing', 'aster-one', 'morrow-zero']),
        );
        expect(executeCount(database, brandsPlans)).toBe(5);

        const withDiscontinued = normalizeQuery(
          { ...brandsQuery, includeDiscontinued: true },
          TEST_CATEGORY,
        );
        expect(executeCount(database, createQueryPlans(withDiscontinued, TEST_CATEGORY))).toBe(6);

        const expectedSorted = [
          'beryl-range',
          'aster-one',
          'aster-two',
          'morrow-zero',
          'morrow-one',
          'morrow-missing',
        ];
        const collected: string[] = [];
        let total = -1;
        for (let page = 1; page <= 3; page += 1) {
          const query = normalizeQuery(
            {
              brands: [],
              includeDiscontinued: false,
              sortKey: 'burr_diameter',
              direction: 'asc',
              page,
              pageSize: 2,
            },
            TEST_CATEGORY,
          );
          const plans = createQueryPlans(query, TEST_CATEGORY);
          const rows = slugsFromRows(executeProducts(database, plans));
          collected.push(...rows);
          expect(executeCount(database, plans)).toBe(6);
          total = executeCount(database, plans);
        }
        expect(collected).toEqual(expectedSorted);
        expect(total).toBe(expectedSorted.length);

        const injected = normalizeQuery(
          {
            brands: ["Aster' OR 1=1 --"],
            includeDiscontinued: true,
            sortKey: 'release_year',
            direction: 'desc',
            page: 1,
            pageSize: 12,
          },
          TEST_CATEGORY,
        );
        const injectedPlans = createQueryPlans(injected, TEST_CATEGORY);
        expect(slugsFromRows(executeProducts(database, injectedPlans))).toEqual([]);
        expect(executeCount(database, injectedPlans)).toBe(0);
        expect(database.prepare('SELECT COUNT(*) AS count FROM products').get()).toEqual({
          count: 7,
        });
      } finally {
        database.close();
      }
    });
  });
});
