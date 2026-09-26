import { lstatSync, readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { createQueryPlans, normalizeQuery, parseCategory, parseSite } from '@wiki-forge/catalog';
import type {
  CatalogPage,
  CatalogQuery,
  PreparedSiteManifest,
  PublicProduct,
} from '@wiki-forge/catalog';

export interface PreparedSiteReader {
  readonly manifest: PreparedSiteManifest;
  query(query: CatalogQuery): CatalogPage;
  listProducts(): PublicProduct[];
  close(): void;
}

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
  if (!/^\/data\/catalog-[a-f0-9]{64}\.sqlite$/.test(databaseUrl)) {
    throw new Error('Prepared database URL is not a safe public data path');
  }

  const siteRoot = path.resolve(directory);
  const publicRoot = path.resolve(siteRoot, 'public');
  const databasePath = path.resolve(publicRoot, `.${databaseUrl}`);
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

  try {
    database.pragma('query_only = ON');
    database.prepare('SELECT document FROM products LIMIT 0').all();
    database.prepare('SELECT product_slug FROM parameters LIMIT 0').all();
    database.prepare('SELECT slug FROM products_fts LIMIT 0').all();
  } catch (error) {
    return closeAfterError(error);
  }

  return {
    manifest,
    query(query) {
      try {
        const normalized = normalizeQuery(query, manifest.category);
        const plans = createQueryPlans(normalized, manifest.category);
        const countRow: unknown = database.prepare(plans.count.sql).get(...plans.count.bindings);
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
          .prepare(effectivePlans.products.sql)
          .all(...effectivePlans.products.bindings);
        const products = rows.map((row) => parseProductDocument(asRecord(row)['document']));
        return {
          products,
          total,
          page,
          pageSize: normalized.pageSize,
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
