import { createQueryPlans, normalizeQuery } from '@wiki-forge/catalog';
import type {
  CatalogPage,
  CatalogQuery,
  CategoryDefinition,
  Availability,
  ProductFact,
  PublicImage,
  PublicProduct,
  SourceEvidence,
  Unit,
} from '@wiki-forge/catalog';
import { createBrowserQueryDriver } from './sqlite/driver.js';
import type { BrowserQueryDriver, QueryResult, QueryStatement, SqlValue } from './sqlite/types.js';

export interface CatalogClient {
  query(query: CatalogQuery): Promise<CatalogPage>;
  close(): Promise<void>;
}

export interface CatalogClientOptions {
  readonly databaseUrl: string;
  readonly category: CategoryDefinition;
  readonly driverFactory?: () => BrowserQueryDriver;
}

export class SupersededQueryError extends Error {
  constructor() {
    super('Query was superseded by a newer pending query');
    this.name = 'SupersededQueryError';
  }
}

interface PendingQuery {
  readonly query: CatalogQuery;
  readonly resolve: (page: CatalogPage) => void;
  readonly reject: (error: Error) => void;
}

export function createCatalogClient(options: CatalogClientOptions): CatalogClient {
  const driverFactory = options.driverFactory ?? createBrowserQueryDriver;
  let driver: BrowserQueryDriver | undefined;
  let connectionClosing: Promise<void> | undefined;
  let activeRequest: Promise<void> | undefined;
  let waitingRequest: PendingQuery | undefined;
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
      await current.open(resolveDatabaseUrl(options.databaseUrl));
      assertOpen();
      return current;
    } catch (error) {
      await disposeConnection();
      throw error;
    }
  }

  async function execute(request: PendingQuery): Promise<void> {
    try {
      const normalized = normalizeQuery(request.query, options.category);
      const plans = createQueryPlans(normalized, options.category);
      const current = await ensureConnection();
      let products = readProducts(await current.query(toStatement(plans.products)));
      const countResult = await current.query(toStatement(plans.count));
      const total = readTotal(countResult);
      const page =
        normalized.page > Math.max(1, Math.ceil(total / normalized.pageSize)) ? 1 : normalized.page;
      if (page !== normalized.page) {
        const corrected = createQueryPlans({ ...normalized, page }, options.category);
        products = readProducts(await current.query(toStatement(corrected.products)));
      }
      request.resolve({
        products,
        total,
        page,
        pageSize: normalized.pageSize,
      });
    } catch (error) {
      await disposeConnection();
      request.reject(asError(error));
    }
  }

  function start(request: PendingQuery): void {
    const work = execute(request);
    activeRequest = work;
    void work.then(() => {
      if (activeRequest !== work) return;
      activeRequest = undefined;
      if (closed || !waitingRequest) return;
      const next = waitingRequest;
      waitingRequest = undefined;
      start(next);
    });
  }

  return {
    query(query) {
      if (closed) return Promise.reject(new Error('Catalog client is closed'));
      if (typeof window === 'undefined') {
        return Promise.reject(new Error('Catalog queries are unavailable during SSR'));
      }

      return new Promise<CatalogPage>((resolve, reject) => {
        const request = { query, resolve, reject };
        if (activeRequest) {
          waitingRequest?.reject(new SupersededQueryError());
          waitingRequest = request;
          return;
        }
        start(request);
      });
    },

    close() {
      if (closePromise) return closePromise;
      closed = true;
      waitingRequest?.reject(new Error('Catalog client was closed before the query ran'));
      waitingRequest = undefined;
      const active = activeRequest;
      closePromise = Promise.all([disposeConnection(), active ?? Promise.resolve()]).then(
        () => undefined,
      );
      return closePromise;
    },
  };
}

function toStatement(plan: {
  readonly name: string;
  readonly sql: string;
  readonly bindings: readonly SqlValue[];
}): QueryStatement {
  return { name: plan.name, sql: plan.sql, bindings: [...plan.bindings] };
}

function resolveDatabaseUrl(databaseUrl: string): string {
  const withoutFilePrefix = databaseUrl.replace(/^file:/i, '');
  const resolved = new URL(withoutFilePrefix, window.location.href);
  if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') {
    throw new Error(`Catalog database URL must use http(s), received ${resolved.protocol}`);
  }
  if (resolved.hash) throw new Error('Catalog database URL must not contain a fragment');
  return resolved.href;
}

function readProducts(result: QueryResult): PublicProduct[] {
  const documentColumns = result.columns
    .map((column, index) => (column === 'document' ? index : -1))
    .filter((index) => index >= 0);
  if (documentColumns.length !== 1) {
    throw new Error('Catalog products query must return one document column');
  }
  const documentColumn = documentColumns[0];
  if (documentColumn === undefined) throw new Error('Catalog document column is missing');
  return result.rows.map((row, index) => parseProductDocument(row[documentColumn], index));
}

function parseProductDocument(value: SqlValue | undefined, rowIndex: number): PublicProduct {
  if (typeof value !== 'string') {
    throw new Error(`Catalog product row ${rowIndex.toString()} has a non-text document`);
  }

  let document: unknown;
  try {
    document = JSON.parse(value) as unknown;
  } catch (error) {
    throw new Error(`Catalog product row ${rowIndex.toString()} contains invalid JSON`, {
      cause: error,
    });
  }
  if (!isRecord(document)) {
    throw new Error(`Catalog product row ${rowIndex.toString()} is not an object`);
  }

  const slug = readNonEmptyString(document['slug'], 'slug');
  const brand = readNonEmptyString(document['brand'], 'brand');
  const model = readNonEmptyString(document['model'], 'model');
  const aliases = document['aliases'];
  if (!isStringArray(aliases)) throw new Error(`Catalog product ${slug} has invalid aliases`);
  const availability = document['availability'];
  if (!isAvailability(availability)) {
    throw new Error(`Catalog product ${slug} has invalid availability`);
  }
  const availabilitySource = document['availabilitySource'];
  const facts = document['facts'];
  if (!isRecord(facts)) throw new Error(`Catalog product ${slug} has invalid facts`);
  const parsedFacts = Object.fromEntries(
    Object.entries(facts).map(([key, fact]) => [key, parseFact(fact, slug, key)]),
  );
  const images = document['images'];
  if (!Array.isArray(images)) throw new Error(`Catalog product ${slug} has invalid images`);

  return {
    slug,
    brand,
    model,
    aliases: [...aliases],
    officialUrl: readNonEmptyString(document['officialUrl'], 'officialUrl'),
    marketEvidence: parseEvidence(document['marketEvidence'], `${slug}.marketEvidence`),
    availability,
    availabilitySource:
      availabilitySource === null
        ? null
        : parseEvidence(availabilitySource, `${slug}.availabilitySource`),
    facts: parsedFacts,
    images: images.map((image, index) => parseImage(image, `${slug}.images[${index.toString()}]`)),
  };
}

function parseFact(value: unknown, slug: string, key: string): ProductFact {
  const label = `${slug}.facts.${key}`;
  if (!isRecord(value) || !Array.isArray(value['sources'])) {
    throw new Error(`Catalog product fact ${label} is malformed`);
  }
  const unit = value['unit'];
  if (!isUnit(unit)) throw new Error(`Catalog product fact ${label} has an invalid unit`);
  const sources = value['sources'].map((source, index) =>
    parseEvidence(source, `${label}.sources[${index.toString()}]`),
  );
  if (sources.length === 0) throw new Error(`Catalog product fact ${label} has no sources`);
  return { value: parseParameterValue(value['value'], label), unit, sources };
}

function parseParameterValue(value: unknown, label: string): ProductFact['value'] {
  if (typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (isStringArray(value)) return value;
  if (
    isRecord(value) &&
    typeof value['min'] === 'number' &&
    Number.isFinite(value['min']) &&
    typeof value['max'] === 'number' &&
    Number.isFinite(value['max']) &&
    value['min'] <= value['max']
  ) {
    return { min: value['min'], max: value['max'] };
  }
  throw new Error(`Catalog product fact ${label} has an invalid value`);
}

function parseEvidence(value: unknown, label: string): SourceEvidence {
  if (!isRecord(value)) throw new Error(`Catalog source ${label} is malformed`);
  const url = readNonEmptyString(value['url'], `${label}.url`);
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(url);
  } catch (error) {
    throw new Error(`Catalog source ${label} has an invalid URL`, { cause: error });
  }
  if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
    throw new Error(`Catalog source ${label} must use http(s)`);
  }
  const retrievedAt = readNonEmptyString(value['retrievedAt'], `${label}.retrievedAt`);
  if (!Number.isFinite(Date.parse(retrievedAt))) {
    throw new Error(`Catalog source ${label} has an invalid retrieval date`);
  }
  return {
    url,
    title: readString(value['title'], `${label}.title`),
    retrievedAt,
    excerpt: readString(value['excerpt'], `${label}.excerpt`),
  };
}

function parseImage(value: unknown, label: string): PublicImage {
  if (!isRecord(value)) throw new Error(`Catalog image ${label} is malformed`);
  const width = value['width'];
  const height = value['height'];
  if (typeof width !== 'number' || !Number.isSafeInteger(width) || width <= 0) {
    throw new Error(`Catalog image ${label} has an invalid width`);
  }
  if (typeof height !== 'number' || !Number.isSafeInteger(height) || height <= 0) {
    throw new Error(`Catalog image ${label} has an invalid height`);
  }
  return {
    url: readNonEmptyString(value['url'], `${label}.url`),
    thumbnailUrl: readNonEmptyString(value['thumbnailUrl'], `${label}.thumbnailUrl`),
    width,
    height,
    alt: readString(value['alt'], `${label}.alt`),
    source: parseEvidence(value['source'], `${label}.source`),
  };
}

function readTotal(result: QueryResult): number {
  if (result.rows.length !== 1) throw new Error('Catalog count query must return exactly one row');
  const row = result.rows[0];
  if (!row) throw new Error('Catalog count query returned no row');
  const preferredColumn = result.columns.findIndex(
    (column) => column === 'total' || column === 'count',
  );
  const value = row[preferredColumn >= 0 ? preferredColumn : 0];
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    throw new Error('Catalog count query returned an invalid total');
  }
  return value;
}

function readString(value: unknown, label: string): string {
  if (typeof value !== 'string') throw new Error(`Catalog field ${label} must be text`);
  return value;
}

function readNonEmptyString(value: unknown, label: string): string {
  const text = readString(value, label);
  if (text.length === 0) throw new Error(`Catalog field ${label} must not be empty`);
  return text;
}

function isAvailability(value: unknown): value is Availability {
  return value === 'available' || value === 'discontinued' || value === 'unknown';
}

function isUnit(value: unknown): value is Unit {
  return (
    value === null ||
    value === 'mm' ||
    value === 'g' ||
    value === 'W' ||
    value === 'rpm' ||
    value === 'g/s' ||
    value === 'count' ||
    value === 'year'
  );
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((entry: unknown) => typeof entry === 'string');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asError(error: unknown): Error {
  return error instanceof Error ? error : new Error(String(error), { cause: error });
}
