import { lstatSync, readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { databaseFilename } from './database-url.js';
import * as catalog from '@wiki-forge/catalog';
import { createQueryPlans, normalizeQuery, parseCategory, parseSite } from '@wiki-forge/catalog';
import type {
  CatalogPage,
  CatalogQuery,
  CategoryDefinition,
  FacetCounts,
  PreparedSiteManifest,
  PublicProduct,
} from '@wiki-forge/catalog';

export interface PreparedSiteReader {
  readonly manifest: PreparedSiteManifest;
  query(query: CatalogQuery): CatalogPage;
  listProducts(): PublicProduct[];
  close(): void;
}

const QUERY_INDEX_NAMES = ['products_lookup_idx', 'parameters_product_key_values_idx'] as const;

export function readPreparedManifest(directory: string): PreparedSiteManifest {
  const manifestPath = path.join(directory, 'manifest.json');
  const manifestInfo = lstatSync(manifestPath);
  if (manifestInfo.isSymbolicLink() || !manifestInfo.isFile()) {
    throw new Error('Prepared manifest must be a regular file inside the site directory');
  }
  const parsed: unknown = JSON.parse(readFileSync(manifestPath, 'utf8'));
  if (!isRecord(parsed) || parsed['schemaVersion'] !== 1) {
    throw new Error('Prepared site manifest is not recognized');
  }

  const site = parseSite(parsed['site']);
  const category = parseCategory(parsed['category']);
  const databaseUrl = parsed['databaseUrl'];
  const productCount = parsed['productCount'];
  const brands = parsed['brands'];
  const generatedAt = parsed['generatedAt'];
  const rejected = parsed['rejected'];

  if (
    typeof databaseUrl !== 'string' ||
    typeof productCount !== 'number' ||
    !Number.isSafeInteger(productCount) ||
    productCount < 0 ||
    !Array.isArray(brands) ||
    !brands.every((brand: unknown) => typeof brand === 'string') ||
    typeof generatedAt !== 'string' ||
    !Number.isFinite(Date.parse(generatedAt)) ||
    !Array.isArray(rejected)
  ) {
    throw new Error('Prepared site manifest has invalid fields');
  }
  const validatedRejected = rejected.map((entry: unknown) => {
    if (
      !isRecord(entry) ||
      typeof entry['slug'] !== 'string' ||
      !Array.isArray(entry['reasons']) ||
      !entry['reasons'].every((reason: unknown) => typeof reason === 'string')
    ) {
      throw new Error('Prepared site manifest has invalid rejection records');
    }
    return { slug: entry['slug'], reasons: entry['reasons'] };
  });

  return {
    schemaVersion: 1,
    site,
    category,
    databaseUrl,
    productCount,
    brands,
    generatedAt,
    rejected: validatedRejected,
  };
}

export function resolvePreparedDatabasePath(directory: string, databaseUrl: string): string {
  const siteRoot = path.resolve(directory);
  const publicRoot = path.resolve(siteRoot, 'public');
  const databasePath = path.resolve(publicRoot, 'data', databaseFilename(databaseUrl));
  if (!isWithin(publicRoot, databasePath)) {
    throw new Error('Prepared database path escapes the public directory');
  }

  const siteRealPath = realpathSync(siteRoot);
  const publicInfo = lstatSync(publicRoot);
  const publicRealPath = realpathSync(publicRoot);
  const databaseInfo = lstatSync(databasePath);
  const databaseRealPath = realpathSync(databasePath);
  if (publicInfo.isSymbolicLink() || !publicInfo.isDirectory()) {
    throw new Error('Prepared public directory must be a real directory');
  }
  if (!isWithin(siteRealPath, publicRealPath) || !databaseInfo.isFile()) {
    throw new Error('Prepared database is outside the site or is not a regular file');
  }
  if (!isWithin(publicRealPath, databaseRealPath)) {
    throw new Error('Prepared database resolves outside the public directory');
  }
  return databaseRealPath;
}

export function openPreparedSite(directory: string): PreparedSiteReader {
  const manifest = readPreparedManifest(directory);
  const databasePath = resolvePreparedDatabasePath(directory, manifest.databaseUrl);
  const database = new Database(databasePath, { readonly: true, fileMustExist: true });
  let closed = false;

  const close = (): void => {
    if (!closed) {
      database.close();
      closed = true;
    }
  };
  const closeAfterError = (error: unknown): never => {
    try {
      close();
    } catch {
      // Preserve the operation error while still attempting to release the handle.
    }
    throw error;
  };

  let hasProductNames = false;
  let hasParameterOptions = false;
  let queryIndexes = new Set<string>();
  try {
    database.pragma('query_only = ON');
    database.prepare('SELECT document FROM products LIMIT 0').all();
    database.prepare('SELECT product_slug FROM parameters LIMIT 0').all();
    database.prepare('SELECT slug FROM products_fts LIMIT 0').all();
    const indexedTables = new Set(
      (
        database
          .prepare(
            `SELECT name FROM sqlite_schema
             WHERE type = 'table' AND name IN ('product_names', 'parameter_options')`,
          )
          .all() as { name: string }[]
      ).map(({ name }) => name),
    );
    hasProductNames = indexedTables.has('product_names');
    hasParameterOptions = indexedTables.has('parameter_options');
    queryIndexes = new Set(
      (
        database
          .prepare(
            `SELECT name FROM sqlite_schema
             WHERE type = 'index' AND name IN (?, ?)`,
          )
          .all(...QUERY_INDEX_NAMES) as { name: string }[]
      ).map(({ name }) => name),
    );
  } catch (error) {
    return closeAfterError(error);
  }

  return {
    manifest,
    query(query) {
      try {
        const normalized = normalizeQuery(query, manifest.category);
        if (normalized.search && !hasProductNames) {
          throw new Error('Prepared database does not include the product name search index');
        }
        if (
          (Object.keys(normalized.selections ?? {}).length > 0 ||
            Object.keys(normalized.flags ?? {}).length > 0) &&
          !hasParameterOptions
        ) {
          throw new Error('Prepared database does not include the parameter options index');
        }
        const plans = createQueryPlans(normalized, manifest.category);
        const countRow: unknown = database
          .prepare(withSupportedIndexHints(plans.count.sql, queryIndexes))
          .get(...plans.count.bindings);
        const total = readTotal(countRow);
        const page =
          normalized.page > Math.max(1, Math.ceil(total / normalized.pageSize))
            ? 1
            : normalized.page;
        const effectivePlans =
          page === normalized.page
            ? plans
            : createQueryPlans({ ...normalized, page }, manifest.category);
        const rows: unknown[] = database
          .prepare(withSupportedIndexHints(effectivePlans.products.sql, queryIndexes))
          .all(...effectivePlans.products.bindings);
        const products = rows.map((row) => parseProductDocument(asRecord(row)['document']));
        let facets: FacetCounts | undefined;
        if (hasParameterOptions && (!normalized.search || hasProductNames)) {
          const facetPlans = readFacetPlans(normalized, manifest.category, manifest.brands);
          const valuesByKey: Record<string, Record<string, number>> = {};
          for (const plan of facetPlans) {
            const facetRows: unknown[] = database
              .prepare(withSupportedIndexHints(plan.sql, queryIndexes))
              .all(...plan.bindings);
            const values = (valuesByKey[plan.key] ??= {});
            for (const facetRow of facetRows) {
              const record = asRecord(facetRow);
              const value = record['value'];
              if (typeof value !== 'string') {
                throw new Error('Catalog facet query returned an invalid value');
              }
              values[value] = readTotal(record);
            }
          }
          facets = valuesByKey;
        }
        return {
          products,
          total,
          page,
          pageSize: normalized.pageSize,
          ...(facets === undefined ? {} : { facets }),
        };
      } catch (error) {
        return closeAfterError(error);
      }
    },
    listProducts() {
      try {
        const rows: unknown[] = database
          .prepare('SELECT document FROM products ORDER BY brand, model, slug')
          .all();
        return rows.map((row) => parseProductDocument(asRecord(row)['document']));
      } catch (error) {
        return closeAfterError(error);
      }
    },
    close,
  };
}

function readFacetPlans(
  query: CatalogQuery,
  category: CategoryDefinition,
  brands: readonly string[],
): {
  readonly key: string;
  readonly sql: string;
  readonly bindings: readonly (string | number | null)[];
}[] {
  const planner: unknown = Reflect.get(catalog, 'createFacetPlans');
  if (typeof planner !== 'function') {
    throw new Error('Catalog does not export createFacetPlans');
  }
  const result: unknown = Reflect.apply(planner, catalog, [query, category, brands]);
  if (!isUnknownArray(result)) {
    throw new Error('Catalog createFacetPlans returned an invalid result');
  }
  return result.map(parseFacetPlan);
}

function parseFacetPlan(value: unknown): {
  readonly key: string;
  readonly sql: string;
  readonly bindings: readonly (string | number | null)[];
} {
  const plan = asRecord(value);
  const key = plan['key'];
  const sql = plan['sql'];
  const bindings = plan['bindings'];
  if (typeof key !== 'string' || typeof sql !== 'string' || !isSqlBindings(bindings)) {
    throw new Error('Catalog createFacetPlans returned an invalid plan');
  }
  return { key, sql, bindings };
}

function isUnknownArray(value: unknown): value is unknown[] {
  return Array.isArray(value);
}

function isSqlBindings(value: unknown): value is readonly (string | number | null)[] {
  return (
    Array.isArray(value) &&
    value.every(
      (binding: unknown) =>
        binding === null || typeof binding === 'string' || typeof binding === 'number',
    )
  );
}

function withSupportedIndexHints(sql: string, indexes: ReadonlySet<string>): string {
  return QUERY_INDEX_NAMES.reduce(
    (current, indexName) =>
      indexes.has(indexName) ? current : current.replaceAll(` INDEXED BY ${indexName}`, ''),
    sql,
  );
}

function parseProductDocument(value: unknown): PublicProduct {
  if (typeof value !== 'string') {
    throw new Error('Public product document is not text');
  }
  const product: unknown = JSON.parse(value);
  if (!isRecord(product) || typeof product['slug'] !== 'string') {
    throw new Error('Public product document is invalid');
  }
  return product as unknown as PublicProduct;
}

function readTotal(row: unknown): number {
  if (!isRecord(row)) {
    throw new Error('Catalog count query returned no row');
  }
  const value = row['total'] ?? row['count'] ?? Object.values(row)[0];
  const total = typeof value === 'number' ? value : Number(value);
  if (!Number.isSafeInteger(total) || total < 0) {
    throw new Error('Catalog count query returned an invalid total');
  }
  return total;
}

function asRecord(value: unknown): Record<string, unknown> {
  if (!isRecord(value)) {
    throw new Error('Catalog query returned an invalid row');
  }
  return value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isWithin(parent: string, candidate: string): boolean {
  const relative = path.relative(parent, candidate);
  return (
    relative === '' ||
    (!relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative))
  );
}
