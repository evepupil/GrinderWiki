import {
  createFacetPlans,
  createProductsBySlugPlan,
  createQueryPlans,
  createSuggestionPlan,
  normalizeQuery,
  rankSearchSuggestions,
} from '@wiki-forge/catalog';
import type {
  CatalogPage,
  CatalogQuery,
  CategoryDefinition,
  FacetPlan,
  PublicProduct,
  SearchSuggestion,
} from '@wiki-forge/catalog';
import { createBrowserQueryDriver } from './sqlite/driver.js';
import type { BrowserQueryDriver, QueryStatement } from './sqlite/types.js';
import {
  mergeFacetCounts,
  parsePublicProducts,
  readFacetCounts,
  readTotal,
} from './catalog-decode.js';
import { createCatalogScheduler, SupersededQueryError } from './catalog-scheduler.js';

export interface CatalogClient {
  query(query: CatalogQuery): Promise<CatalogPage>;
  suggest(
    text: string,
    scope?: 'header-search' | 'compare-search',
  ): Promise<readonly SearchSuggestion[]>;
  products(slugs: readonly string[]): Promise<readonly PublicProduct[]>;
  close(): Promise<void>;
}

export interface CatalogClientOptions {
  readonly databaseUrl: string;
  readonly category: CategoryDefinition;
  readonly brands?: readonly string[];
  readonly driverFactory?: () => BrowserQueryDriver;
}

export { SupersededQueryError };

export function createCatalogClient(options: CatalogClientOptions): CatalogClient {
  const driverFactory = options.driverFactory ?? createBrowserQueryDriver;
  const scheduler = createCatalogScheduler();
  let driver: BrowserQueryDriver | undefined;
  let connectionClosing: Promise<void> | undefined;
  let closed = false;
  let closePromise: Promise<void> | undefined;

  function disposeConnection(): Promise<void> {
    if (!driver) return connectionClosing ?? Promise.resolve();
    const current = driver;
    driver = undefined;
    const closing = Promise.resolve()
      .then(() => current.close())
      .catch(() => undefined);
    connectionClosing = closing;
    void closing.then(() => {
      if (connectionClosing === closing) connectionClosing = undefined;
    });
    return closing;
  }

  function assertOpen(): void {
    if (closed) throw new Error('Catalog client is closed');
  }

  async function ensureConnection(): Promise<BrowserQueryDriver> {
    assertOpen();
    if (driver) return driver;
    if (connectionClosing) await connectionClosing;
    assertOpen();

    const current = driverFactory();
    driver = current;
    try {
      await current.open(resolveCatalogDatabaseUrl(options.databaseUrl));
      assertOpen();
      return current;
    } catch (error) {
      await disposeConnection();
      throw error;
    }
  }

  async function executeQuery(query: CatalogQuery): Promise<CatalogPage> {
    try {
      const normalized = normalizeQuery(query, options.category);
      const plans = createQueryPlans(normalized, options.category);
      const current = await ensureConnection();
      let products = parsePublicProducts(await current.query(toStatement(plans.products)));
      const total = readTotal(await current.query(toStatement(plans.count)));
      const page =
        normalized.page > Math.max(1, Math.ceil(total / normalized.pageSize)) ? 1 : normalized.page;
      if (page !== normalized.page) {
        const corrected = createQueryPlans({ ...normalized, page }, options.category);
        products = parsePublicProducts(await current.query(toStatement(corrected.products)));
      }

      const hasM2Conditions =
        (normalized.search?.length ?? 0) > 0 ||
        Object.keys(normalized.ranges ?? {}).length > 0 ||
        Object.keys(normalized.selections ?? {}).length > 0 ||
        Object.keys(normalized.flags ?? {}).length > 0;
      const facetPlans =
        options.brands !== undefined || hasM2Conditions
          ? createFacetPlans(normalized, options.category, options.brands ?? [])
          : [];
      const facets = await readFacets(current, facetPlans);
      const suggestions =
        total === 0 && normalized.search
          ? await loadSuggestions(current, normalized.search)
          : undefined;

      return {
        products,
        total,
        page,
        pageSize: normalized.pageSize,
        ...(facetPlans.length > 0 ? { facets } : {}),
        ...(suggestions && suggestions.length > 0 ? { suggestions } : {}),
      };
    } catch (error) {
      await disposeConnection();
      throw asError(error);
    }
  }

  async function readFacets(current: BrowserQueryDriver, plans: readonly FacetPlan[]) {
    const entries: { readonly key: string; readonly counts: Readonly<Record<string, number>> }[] =
      [];
    for (const plan of plans) {
      const result = await current.query(toStatement(plan));
      entries.push({ key: plan.key, counts: readFacetCounts(plan.key, result) });
    }
    return mergeFacetCounts(entries);
  }

  async function loadSuggestions(
    current: BrowserQueryDriver,
    text: string,
  ): Promise<readonly SearchSuggestion[]> {
    const plan = createSuggestionPlan(text, 8, false);
    const products = parsePublicProducts(await current.query(toStatement(plan)));
    if (products.length > 0) return rankSuggestions(text, products, 8);
    const nearPlan = createSuggestionPlan(text, 100, true);
    const nearProducts = parsePublicProducts(await current.query(toStatement(nearPlan)));
    return rankSuggestions(text, nearProducts, 5);
  }

  async function executeSuggestion(text: string): Promise<readonly SearchSuggestion[]> {
    try {
      const current = await ensureConnection();
      const plan = createSuggestionPlan(text, 8, false);
      const exactProducts = parsePublicProducts(await current.query(toStatement(plan)));
      if (exactProducts.length > 0) return rankSuggestions(text, exactProducts, 8);
      const nearPlan = createSuggestionPlan(text, 100, true);
      const nearProducts = parsePublicProducts(await current.query(toStatement(nearPlan)));
      return rankSuggestions(text, nearProducts, 5);
    } catch (error) {
      await disposeConnection();
      throw asError(error);
    }
  }

  async function executeProducts(slugs: readonly string[]): Promise<readonly PublicProduct[]> {
    try {
      const requested = [...new Set(slugs)].slice(0, 4);
      if (requested.length === 0) return [];
      const current = await ensureConnection();
      const plan = createProductsBySlugPlan(requested);
      const found = parsePublicProducts(await current.query(toStatement(plan)));
      const bySlug = new Map<string, PublicProduct>();
      for (const product of found) {
        if (!requested.includes(product.slug) || bySlug.has(product.slug)) {
          throw new Error(`Catalog by-slug query returned an unexpected product ${product.slug}`);
        }
        bySlug.set(product.slug, product);
      }
      return requested.flatMap((slug) => {
        const product = bySlug.get(slug);
        return product ? [product] : [];
      });
    } catch (error) {
      await disposeConnection();
      throw asError(error);
    }
  }

  return {
    query(query) {
      if (closed) return Promise.reject(new Error('Catalog client is closed'));
      if (typeof window === 'undefined') {
        return Promise.reject(new Error('Catalog queries are unavailable during SSR'));
      }
      return scheduler.schedule('catalog', () => executeQuery(query));
    },

    suggest(text, scope = 'header-search') {
      if (closed) return Promise.reject(new Error('Catalog client is closed'));
      if (typeof window === 'undefined') {
        return Promise.reject(new Error('Catalog queries are unavailable during SSR'));
      }
      return scheduler.schedule(scope, () => executeSuggestion(text));
    },

    products(slugs) {
      if (closed) return Promise.reject(new Error('Catalog client is closed'));
      if (typeof window === 'undefined') {
        return Promise.reject(new Error('Catalog queries are unavailable during SSR'));
      }
      return scheduler.schedule('compare-products', () => executeProducts(slugs));
    },

    close() {
      if (closePromise) return closePromise;
      closed = true;
      closePromise = Promise.all([scheduler.close(), disposeConnection()]).then(() => undefined);
      return closePromise;
    },
  };
}

function rankSuggestions(
  text: string,
  products: readonly PublicProduct[],
  limit: number,
): readonly SearchSuggestion[] {
  if (text.trim().length > 0) return rankSearchSuggestions(text, products, limit);
  return products.slice(0, Math.min(limit, 8)).map((product) => ({
    slug: product.slug,
    brand: product.brand,
    model: product.model,
    imageUrl: product.images[0]?.thumbnailUrl ?? null,
    match: 'prefix',
  }));
}

export function resolveCatalogDatabaseUrl(databaseUrl: string): string {
  if (typeof window === 'undefined') {
    throw new Error('Catalog database URLs can only be resolved in a browser');
  }
  const withoutFilePrefix = databaseUrl.replace(/^file:/i, '');
  const resolved = new URL(withoutFilePrefix, window.location.href);
  if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') {
    throw new Error(`Catalog database URL must use http(s), received ${resolved.protocol}`);
  }
  if (resolved.hash) throw new Error('Catalog database URL must not contain a fragment');
  return resolved.href;
}

function toStatement(plan: {
  readonly name: string;
  readonly sql: string;
  readonly bindings: readonly (string | number | null)[];
}): QueryStatement {
  return { name: plan.name, sql: plan.sql, bindings: [...plan.bindings] };
}

function asError(error: unknown): Error {
  return error instanceof Error ? error : new Error(String(error), { cause: error });
}
