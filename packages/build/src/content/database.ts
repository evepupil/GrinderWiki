import Database from 'better-sqlite3';
import type {
  BrandSummary,
  DerivedCatalog,
  ParameterDistribution,
  ParameterPosition,
  ProductEnrichment,
  PublicProduct,
  RankingDefinition,
  SourceEvidence,
} from '@wiki-forge/catalog';
import { deriveCatalogContent } from '@wiki-forge/catalog';
import { readPreparedManifest, resolvePreparedDatabasePath } from '../reader.js';

const CONTENT_KEYS = ['distributions', 'rankings', 'brands'] as const;
type SqliteDatabase = InstanceType<typeof Database>;

export function writeContentTables(database: SqliteDatabase, content: DerivedCatalog): void {
  database.exec(`
    CREATE TABLE IF NOT EXISTS site_content (
      "key" TEXT PRIMARY KEY NOT NULL,
      document TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS product_related (
      source_slug TEXT NOT NULL,
      target_slug TEXT NOT NULL,
      position INTEGER NOT NULL CHECK (position >= 0 AND position < 3),
      PRIMARY KEY (source_slug, target_slug)
    );
    CREATE INDEX IF NOT EXISTS product_related_source_position_idx
      ON product_related(source_slug, position);
  `);

  const insertContent = database.prepare(
    'INSERT INTO site_content ("key", document) VALUES (?, ?)',
  );
  const insertRelated = database.prepare(
    'INSERT INTO product_related (source_slug, target_slug, position) VALUES (?, ?, ?)',
  );
  const write = database.transaction(() => {
    database.prepare('DELETE FROM site_content').run();
    database.prepare('DELETE FROM product_related').run();
    insertContent.run('distributions', JSON.stringify(content.distributions));
    insertContent.run('rankings', JSON.stringify(content.rankings));
    insertContent.run('brands', JSON.stringify(content.brands));

    for (const [sourceSlug, enrichment] of Object.entries(content.products)) {
      const targets = new Set<string>();
      let position = 0;
      for (const targetSlug of enrichment.relatedSlugs) {
        if (
          position >= 3 ||
          targetSlug === sourceSlug ||
          !Object.hasOwn(content.products, targetSlug) ||
          targets.has(targetSlug)
        ) {
          continue;
        }
        targets.add(targetSlug);
        insertRelated.run(sourceSlug, targetSlug, position);
        position += 1;
      }
    }
  });
  write();
}

export function readPreparedContent(directory: string): DerivedCatalog {
  const manifest = readPreparedManifest(directory);
  const databasePath = resolvePreparedDatabasePath(directory, manifest.databaseUrl);
  const database = new Database(databasePath, { readonly: true, fileMustExist: true });

  try {
    database.pragma('query_only = ON');
    const contentTable = database
      .prepare(
        `SELECT 1 AS found FROM sqlite_schema
         WHERE type = 'table' AND name = 'site_content'`,
      )
      .get();
    const hasContentTable = contentTable !== undefined;
    const productRows = database.prepare('SELECT document FROM products ORDER BY slug').all() as {
      document: unknown;
    }[];
    const products: PublicProduct[] = [];
    const enrichments: Record<string, ProductEnrichment> = {};
    const seenSlugs = new Set<string>();

    for (const row of productRows) {
      const product = parseContentProduct(row.document);
      if (seenSlugs.has(product.slug)) {
        throw new Error('Prepared database contains duplicate product slugs');
      }
      seenSlugs.add(product.slug);
      products.push(product);

      if (hasContentTable) {
        const enrichment = product.enrichment;
        if (!isProductEnrichment(enrichment, product.slug)) {
          throw new Error(`Prepared product ${product.slug} has invalid enrichment`);
        }
        enrichments[product.slug] = enrichment;
      }
    }

    if (!hasContentTable) {
      return deriveCatalogContent(products, manifest.category);
    }

    const content = readSiteContent(database);
    return { ...content, products: enrichments };
  } finally {
    database.close();
  }
}

function readSiteContent(
  database: SqliteDatabase,
): Pick<DerivedCatalog, 'distributions' | 'rankings' | 'brands'> {
  const rows = database
    .prepare('SELECT "key", document FROM site_content ORDER BY "key"')
    .all() as { key: unknown; document: unknown }[];
  const documents = new Map<string, string>();
  for (const row of rows) {
    if (
      typeof row.key !== 'string' ||
      !CONTENT_KEYS.some((key) => key === row.key) ||
      typeof row.document !== 'string' ||
      documents.has(row.key)
    ) {
      throw new Error('Prepared content table contains invalid records');
    }
    documents.set(row.key, row.document);
  }

  if (CONTENT_KEYS.some((key) => !documents.has(key))) {
    throw new Error('Prepared content table is incomplete');
  }
  return {
    distributions: parseContentDocument(
      documents.get('distributions'),
      isDistributionArray,
      'distributions',
    ),
    rankings: parseContentDocument(documents.get('rankings'), isRankingArray, 'rankings'),
    brands: parseContentDocument(documents.get('brands'), isBrandArray, 'brands'),
  };
}

function parseContentDocument<T>(
  document: string | undefined,
  isExpected: (value: unknown) => value is T,
  label: string,
): T {
  if (document === undefined) {
    throw new Error(`Prepared ${label} content is missing`);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(document);
  } catch {
    throw new Error(`Prepared ${label} content is not valid JSON`);
  }
  if (!isExpected(parsed)) {
    throw new Error(`Prepared ${label} content has an invalid structure`);
  }
  return parsed;
}

function parseContentProduct(document: unknown): PublicProduct {
  if (typeof document !== 'string') {
    throw new Error('Public product document is not text');
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(document);
  } catch {
    throw new Error('Public product document is not valid JSON');
  }
  if (
    !isRecord(parsed) ||
    typeof parsed['slug'] !== 'string' ||
    !/^[a-z0-9][a-z0-9-]{0,95}$/.test(parsed['slug']) ||
    typeof parsed['brand'] !== 'string' ||
    typeof parsed['model'] !== 'string' ||
    !isRecord(parsed['facts']) ||
    !Object.values(parsed['facts']).every(isDerivableFact)
  ) {
    throw new Error('Public product document has an invalid structure');
  }
  return parsed as unknown as PublicProduct;
}

function isDerivableFact(value: unknown): boolean {
  return isRecord(value) && isParameterValue(value['value']);
}

function isParameterValue(value: unknown): boolean {
  if (typeof value === 'string' || typeof value === 'boolean') return true;
  if (typeof value === 'number') return Number.isFinite(value) && value >= 0;
  if (Array.isArray(value)) return value.every((entry: unknown) => typeof entry === 'string');
  return (
    isRecord(value) &&
    typeof value['min'] === 'number' &&
    Number.isFinite(value['min']) &&
    value['min'] >= 0 &&
    typeof value['max'] === 'number' &&
    Number.isFinite(value['max']) &&
    value['max'] >= value['min']
  );
}

function isDistributionArray(value: unknown): value is readonly ParameterDistribution[] {
  return Array.isArray(value) && value.every(isDistribution);
}

function isDistribution(value: unknown): value is ParameterDistribution {
  return (
    isRecord(value) &&
    typeof value['key'] === 'string' &&
    typeof value['group'] === 'string' &&
    isNonnegativeInteger(value['count']) &&
    isFiniteNumber(value['min']) &&
    isFiniteNumber(value['max']) &&
    isFiniteNumber(value['median']) &&
    Array.isArray(value['bins']) &&
    value['bins'].every(
      (bin: unknown) =>
        isRecord(bin) &&
        isFiniteNumber(bin['min']) &&
        isFiniteNumber(bin['max']) &&
        isNonnegativeInteger(bin['count']),
    )
  );
}

function isRankingArray(value: unknown): value is readonly RankingDefinition[] {
  return Array.isArray(value) && value.every(isRanking);
}

function isRanking(value: unknown): value is RankingDefinition {
  return (
    isRecord(value) &&
    typeof value['slug'] === 'string' &&
    typeof value['key'] === 'string' &&
    (value['group'] === 'all' || value['group'] === 'electric' || value['group'] === 'manual') &&
    (value['direction'] === 'lower' || value['direction'] === 'higher') &&
    Array.isArray(value['entries']) &&
    value['entries'].every(
      (entry: unknown) =>
        isRecord(entry) &&
        typeof entry['slug'] === 'string' &&
        isPositiveInteger(entry['rank']) &&
        isFiniteNumber(entry['value']),
    )
  );
}

function isBrandArray(value: unknown): value is readonly BrandSummary[] {
  return Array.isArray(value) && value.every(isBrandSummary);
}

function isBrandSummary(value: unknown): value is BrandSummary {
  return (
    isRecord(value) &&
    typeof value['id'] === 'string' &&
    typeof value['name'] === 'string' &&
    isNonnegativeInteger(value['count']) &&
    (typeof value['website'] === 'string' || value['website'] === null) &&
    (typeof value['country'] === 'string' || value['country'] === null) &&
    (value['source'] === null || isSourceEvidence(value['source'])) &&
    isStringArray(value['slugs'])
  );
}

function isProductEnrichment(value: unknown, slug: string): value is ProductEnrichment {
  if (
    !isRecord(value) ||
    !isRecord(value['positions']) ||
    !Object.values(value['positions']).every(isParameterPosition) ||
    !isStringArray(value['leaders']) ||
    !isStringArray(value['relatedSlugs']) ||
    value['relatedSlugs'].length > 3 ||
    value['relatedSlugs'].includes(slug) ||
    new Set(value['relatedSlugs']).size !== value['relatedSlugs'].length
  ) {
    return false;
  }
  return true;
}

function isParameterPosition(value: unknown): value is ParameterPosition {
  return (
    isRecord(value) &&
    isFiniteNumber(value['value']) &&
    isFiniteNumber(value['min']) &&
    isFiniteNumber(value['max']) &&
    isPositiveInteger(value['count']) &&
    isNonnegativeInteger(value['lowerCount']) &&
    isPositiveInteger(value['equalCount']) &&
    isFiniteNumber(value['percentile']) &&
    value['percentile'] >= 0 &&
    value['percentile'] <= 100
  );
}

function isSourceEvidence(value: unknown): value is SourceEvidence {
  return (
    isRecord(value) &&
    typeof value['url'] === 'string' &&
    typeof value['title'] === 'string' &&
    typeof value['retrievedAt'] === 'string' &&
    typeof value['excerpt'] === 'string'
  );
}

function isStringArray(value: unknown): value is readonly string[] {
  return Array.isArray(value) && value.every((entry: unknown) => typeof entry === 'string');
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isNonnegativeInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}
