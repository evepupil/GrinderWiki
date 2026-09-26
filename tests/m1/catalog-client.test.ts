import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CatalogQuery, PublicProduct } from '@wiki-forge/catalog';
import {
  createCatalogClient,
  SupersededQueryError,
} from '../../apps/site/src/workers/catalog-client.js';
import type {
  BrowserQueryDriver,
  QueryResult,
  QueryStatement,
  SqlValue,
} from '../../apps/site/src/workers/sqlite/types.js';
import { expectDefined, makeProduct, TEST_CATEGORY } from './helpers.js';

interface Deferred<T> {
  readonly promise: Promise<T>;
  resolve(value: T): void;
  reject(error: unknown): void;
}

interface FakeDriver {
  readonly driver: BrowserQueryDriver;
  readonly openUrls: string[];
  readonly queryStatements: QueryStatement[];
  readonly closeCount: number;
}

interface DriverFactoryController {
  readonly factory: () => BrowserQueryDriver;
  readonly createdDrivers: FakeDriver[];
}

function createDeferred<T>(): Deferred<T> {
  let resolvePromise: ((value: T | PromiseLike<T>) => void) | undefined;
  let rejectPromise: ((reason?: unknown) => void) | undefined;
  const promise = new Promise<T>((resolve, reject) => {
    resolvePromise = resolve;
    rejectPromise = reject;
  });

  return {
    promise,
    resolve(value) {
      const resolveValue = expectDefined(resolvePromise);
      resolveValue(value);
    },
    reject(error) {
      const rejectValue = expectDefined(rejectPromise);
      rejectValue(error);
    },
  };
}

function createFakeDriver(
  queryHandler: (statement: QueryStatement, index: number) => Promise<QueryResult>,
): FakeDriver {
  const openUrls: string[] = [];
  const queryStatements: QueryStatement[] = [];
  let closeCount = 0;
  const driver: BrowserQueryDriver = {
    open(databaseUrl) {
      openUrls.push(databaseUrl);
      return Promise.resolve();
    },
    query(statement) {
      queryStatements.push(statement);
      return queryHandler(statement, queryStatements.length - 1);
    },
    close() {
      closeCount += 1;
      return Promise.resolve();
    },
  };

  return {
    driver,
    openUrls,
    queryStatements,
    get closeCount() {
      return closeCount;
    },
  };
}

function createDriverFactory(drivers: readonly FakeDriver[]): DriverFactoryController {
  const createdDrivers: FakeDriver[] = [];
  let nextDriver = 0;
  return {
    factory() {
      const fakeDriver = drivers[nextDriver];
      nextDriver += 1;
      if (fakeDriver === undefined) throw new Error('No fake driver is available');
      createdDrivers.push(fakeDriver);
      return fakeDriver.driver;
    },
    createdDrivers,
  };
}

function queryFor(brand: string, page: number): CatalogQuery {
  return {
    brands: [brand],
    includeDiscontinued: false,
    sortKey: 'release_year',
    direction: 'desc',
    page,
    pageSize: 6,
  };
}

function publicProduct(slug: string): PublicProduct {
  const input = makeProduct({ slug, brand: `Brand ${slug}`, model: `Model ${slug}` });
  return {
    slug: input.slug,
    brand: input.brand,
    model: input.model,
    aliases: input.aliases,
    officialUrl: input.officialUrl,
    marketEvidence: input.marketEvidence,
    availability: input.availability,
    availabilitySource: input.availabilitySource,
    facts: input.facts,
    images: input.images.map((image, index) => ({
      url: `/media/${slug}-${index.toString()}.webp`,
      thumbnailUrl: `/media/${slug}-${index.toString()}-thumb.webp`,
      width: 1200,
      height: 900,
      alt: image.alt,
      source: image.source,
    })),
  };
}

function productsResult(products: readonly PublicProduct[]): QueryResult {
  return {
    columns: ['document'],
    rows: products.map((product): readonly SqlValue[] => [JSON.stringify(product)]),
    durationMs: 0,
  };
}

function countResult(total: SqlValue): QueryResult {
  return {
    columns: ['total'],
    rows: [[total]],
    durationMs: 0,
  };
}

async function waitFor(condition: () => boolean): Promise<void> {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    if (condition()) return;
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
  if (!condition()) throw new Error('Timed out waiting for the fake driver');
}

function installBrowserLocation(): void {
  vi.stubGlobal('window', { location: { href: 'https://catalog.example.test/catalog/' } });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('catalog client query scheduling', () => {
  it('executes A, replaces waiting B with C, and returns each list with its count', async () => {
    installBrowserLocation();
    const responses = [
      createDeferred<QueryResult>(),
      createDeferred<QueryResult>(),
      createDeferred<QueryResult>(),
      createDeferred<QueryResult>(),
    ];
    const driver = createFakeDriver((_statement, index) => {
      const response = responses[index];
      if (response === undefined) throw new Error(`Unexpected query ${index.toString()}`);
      return response.promise;
    });
    const controller = createDriverFactory([driver]);
    const client = createCatalogClient({
      databaseUrl: 'file:/data/catalog.sqlite',
      category: TEST_CATEGORY,
      driverFactory: controller.factory,
    });
    const alpha = publicProduct('alpha');
    const charlie = publicProduct('charlie');

    const queryA = client.query(queryFor('Alpha', 1));
    await waitFor(() => driver.queryStatements.length === 1);
    const queryB = client.query(queryFor('Bravo', 2));
    const queryC = client.query(queryFor('Charlie', 3));

    await expect(queryB).rejects.toBeInstanceOf(SupersededQueryError);

    expect(driver.queryStatements).toHaveLength(1);
    expect(driver.queryStatements[0]?.bindings).toContain('Alpha');
    expect(driver.queryStatements[0]?.bindings).not.toContain('Bravo');
    expect(driver.queryStatements[0]?.bindings).not.toContain('Charlie');

    expectDefined(responses[0]).resolve(productsResult([alpha]));
    await waitFor(() => driver.queryStatements.length === 2);
    expect(driver.queryStatements[1]?.name).toBe('count');
    expectDefined(responses[1]).resolve(countResult(1));
    await waitFor(() => driver.queryStatements.length === 3);
    expect(driver.queryStatements[2]?.bindings).toContain('Charlie');
    expect(driver.queryStatements[2]?.bindings).not.toContain('Bravo');
    expectDefined(responses[2]).resolve(productsResult([charlie]));
    await waitFor(() => driver.queryStatements.length === 4);
    expect(driver.queryStatements[3]?.name).toBe('count');
    expect(driver.queryStatements[3]?.bindings).toContain('Charlie');
    expectDefined(responses[3]).resolve(countResult(13));

    await expect(queryA).resolves.toEqual({
      products: [alpha],
      total: 1,
      page: 1,
      pageSize: 6,
    });
    await expect(queryC).resolves.toEqual({
      products: [charlie],
      total: 13,
      page: 3,
      pageSize: 6,
    });
    expect(driver.queryStatements.map(({ name }) => name)).toEqual([
      'products',
      'count',
      'products',
      'count',
    ]);
    expect(controller.createdDrivers).toHaveLength(1);
    await client.close();
  });

  it('re-queries the first page when the requested page is beyond the result range', async () => {
    installBrowserLocation();
    const firstPageProduct = publicProduct('first-page');
    const responses: readonly QueryResult[] = [
      productsResult([]),
      countResult(13),
      productsResult([firstPageProduct]),
    ];
    const driver = createFakeDriver((_statement, index) =>
      Promise.resolve(expectDefined(responses[index])),
    );
    const controller = createDriverFactory([driver]);
    const client = createCatalogClient({
      databaseUrl: 'file:/data/catalog.sqlite',
      category: TEST_CATEGORY,
      driverFactory: controller.factory,
    });

    await expect(client.query(queryFor('First page', 4))).resolves.toEqual({
      products: [firstPageProduct],
      total: 13,
      page: 1,
      pageSize: 6,
    });

    expect(driver.queryStatements.map(({ name }) => name)).toEqual([
      'products',
      'count',
      'products',
    ]);
    expect(driver.queryStatements[0]?.bindings.at(-1)).toBe(18);
    expect(driver.queryStatements[2]?.bindings.at(-1)).toBe(0);
    expect(controller.createdDrivers).toHaveLength(1);
    await client.close();
  });

  it('closes the failed driver and rebuilds it for the next successful query', async () => {
    installBrowserLocation();
    const failedDriver = createFakeDriver(() =>
      Promise.reject(new Error('database request failed')),
    );
    const recoveredProduct = publicProduct('recovered');
    const recoveredDriver = createFakeDriver((_statement, index) =>
      Promise.resolve(index === 0 ? productsResult([recoveredProduct]) : countResult(1)),
    );
    const controller = createDriverFactory([failedDriver, recoveredDriver]);
    const client = createCatalogClient({
      databaseUrl: '/data/catalog.sqlite',
      category: TEST_CATEGORY,
      driverFactory: controller.factory,
    });

    await expect(client.query(queryFor('Failed', 1))).rejects.toThrow('database request failed');
    expect(failedDriver.closeCount).toBe(1);
    expect(controller.createdDrivers).toEqual([failedDriver]);

    await expect(client.query(queryFor('Recovered', 1))).resolves.toEqual({
      products: [recoveredProduct],
      total: 1,
      page: 1,
      pageSize: 6,
    });
    expect(controller.createdDrivers).toEqual([failedDriver, recoveredDriver]);
    expect(recoveredDriver.openUrls).toEqual(['https://catalog.example.test/data/catalog.sqlite']);
    expect(recoveredDriver.queryStatements.map(({ name }) => name)).toEqual(['products', 'count']);
    await client.close();
  });

  it('rejects a waiting query on close, makes repeated close safe, and rejects later queries', async () => {
    installBrowserLocation();
    const responses = [createDeferred<QueryResult>(), createDeferred<QueryResult>()];
    const driver = createFakeDriver((_statement, index) => {
      const response = responses[index];
      if (response === undefined) throw new Error(`Unexpected query ${index.toString()}`);
      return response.promise;
    });
    const controller = createDriverFactory([driver]);
    const client = createCatalogClient({
      databaseUrl: 'file:/data/catalog.sqlite',
      category: TEST_CATEGORY,
      driverFactory: controller.factory,
    });
    const activeProduct = publicProduct('active');

    const activeQuery = client.query(queryFor('Active', 1));
    await waitFor(() => driver.queryStatements.length === 1);
    const waitingQuery = client.query(queryFor('Waiting', 2));
    const closePromise = client.close();
    const repeatedClose = client.close();

    expect(repeatedClose).toBe(closePromise);
    await expect(waitingQuery).rejects.toThrow('closed before the query ran');
    await expect(client.query(queryFor('After close', 1))).rejects.toThrow(
      'Catalog client is closed',
    );
    expect(driver.closeCount).toBe(1);

    expectDefined(responses[0]).resolve(productsResult([activeProduct]));
    await waitFor(() => driver.queryStatements.length === 2);
    expectDefined(responses[1]).resolve(countResult(1));
    await expect(activeQuery).resolves.toEqual({
      products: [activeProduct],
      total: 1,
      page: 1,
      pageSize: 6,
    });
    await closePromise;
    expect(driver.closeCount).toBe(1);
    expect(controller.createdDrivers).toHaveLength(1);
  });

  it('closes the driver when product JSON or the total value cannot be decoded', async () => {
    installBrowserLocation();
    const invalidJsonDriver = createFakeDriver(() =>
      Promise.resolve({
        columns: ['document'],
        rows: [['{invalid json']],
        durationMs: 0,
      }),
    );
    const invalidJsonController = createDriverFactory([invalidJsonDriver]);
    const invalidJsonClient = createCatalogClient({
      databaseUrl: 'file:/data/catalog.sqlite',
      category: TEST_CATEGORY,
      driverFactory: invalidJsonController.factory,
    });

    await expect(invalidJsonClient.query(queryFor('Broken JSON', 1))).rejects.toThrow(
      'contains invalid JSON',
    );
    expect(invalidJsonDriver.closeCount).toBe(1);
    await invalidJsonClient.close();

    const validProduct = publicProduct('bad-total');
    const invalidTotalDriver = createFakeDriver((_statement, index) =>
      Promise.resolve(index === 0 ? productsResult([validProduct]) : countResult('not-a-number')),
    );
    const invalidTotalController = createDriverFactory([invalidTotalDriver]);
    const invalidTotalClient = createCatalogClient({
      databaseUrl: 'file:/data/catalog.sqlite',
      category: TEST_CATEGORY,
      driverFactory: invalidTotalController.factory,
    });

    await expect(invalidTotalClient.query(queryFor('Bad total', 1))).rejects.toThrow(
      'invalid total',
    );
    expect(invalidTotalDriver.closeCount).toBe(1);
    await invalidTotalClient.close();
  });
});
