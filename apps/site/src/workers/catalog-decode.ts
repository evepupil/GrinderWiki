import type {
  Availability,
  BrandInfo,
  FacetCounts,
  ProductEnrichment,
  ProductFact,
  ProductRelations,
  PublicImage,
  PublicProduct,
  SourceEvidence,
  Unit,
} from '@wiki-forge/catalog';
import type { QueryResult, SqlValue } from './sqlite/types.js';

export function parsePublicProducts(result: QueryResult): PublicProduct[] {
  const documentColumn = uniqueColumn(result, 'document');
  return result.rows.map((row, index) => {
    assertRowWidth(result, row, index);
    return parseProductDocument(row[documentColumn], index);
  });
}

export function readTotal(result: QueryResult): number {
  if (result.rows.length !== 1) throw new Error('Catalog count query must return exactly one row');
  const totalColumns = result.columns.filter((column) => column === 'total' || column === 'count');
  if (totalColumns.length !== 1) throw new Error('Catalog count query has an invalid total column');
  const row = result.rows[0];
  if (!row) throw new Error('Catalog count query returned no row');
  assertRowWidth(result, row, 0);
  const value = row[result.columns.indexOf(totalColumns[0] ?? '')];
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    throw new Error('Catalog count query returned an invalid total');
  }
  return value;
}

export function readFacetCounts(
  planKey: string,
  result: QueryResult,
): Readonly<Record<string, number>> {
  if (!planKey) throw new Error('Catalog facet plan has an empty key');
  const valueColumn = uniqueColumn(result, 'value');
  const totalColumn = uniqueColumn(result, 'total');
  const counts = new Map<string, number>();
  result.rows.forEach((row, index) => {
    assertRowWidth(result, row, index);
    const value = row[valueColumn];
    const count = row[totalColumn];
    let key: string;
    if (typeof value === 'string') key = value;
    else if (value === 0) key = 'false';
    else if (value === 1) key = 'true';
    else throw new Error(`Catalog facet ${planKey} row ${index.toString()} has an invalid value`);
    if (counts.has(key)) {
      throw new Error(`Catalog facet ${planKey} returned duplicate value ${key}`);
    }
    if (typeof count !== 'number' || !Number.isSafeInteger(count) || count < 0) {
      throw new Error(`Catalog facet ${planKey} row ${index.toString()} has an invalid count`);
    }
    counts.set(key, count);
  });
  return Object.fromEntries(counts);
}

export function mergeFacetCounts(
  entries: readonly { readonly key: string; readonly counts: Readonly<Record<string, number>> }[],
): FacetCounts {
  const facets = new Map<string, Readonly<Record<string, number>>>();
  for (const entry of entries) {
    if (facets.has(entry.key)) {
      throw new Error(`Catalog returned duplicate facet key ${entry.key}`);
    }
    facets.set(entry.key, entry.counts);
  }
  return Object.fromEntries(facets);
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
  if (!isRecord(document))
    throw new Error(`Catalog product row ${rowIndex.toString()} is not an object`);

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
    ...(Object.hasOwn(document, 'brandInfo')
      ? { brandInfo: parseBrandInfo(document['brandInfo'], `${slug}.brandInfo`) }
      : {}),
    ...(Object.hasOwn(document, 'relations')
      ? { relations: parseRelations(document['relations'], slug) }
      : {}),
    facts: parsedFacts,
    images: images.map((image, index) => parseImage(image, `${slug}.images[${index.toString()}]`)),
    ...(Object.hasOwn(document, 'enrichment')
      ? { enrichment: parseEnrichment(document['enrichment'], slug) }
      : {}),
  };
}

function parseBrandInfo(value: unknown, label: string): BrandInfo | null {
  if (value === null) return null;
  if (!isRecord(value)) throw new Error(`Catalog brand info ${label} is malformed`);
  const website = readNonEmptyString(value['website'], `${label}.website`);
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(website);
  } catch (error) {
    throw new Error(`Catalog brand info ${label} has an invalid website`, { cause: error });
  }
  if (
    website !== website.trim() ||
    (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') ||
    parsedUrl.hostname.length === 0
  ) {
    throw new Error(`Catalog brand info ${label} website must use http(s)`);
  }
  const country = value['country'];
  if (country !== null && typeof country !== 'string') {
    throw new Error(`Catalog brand info ${label} has an invalid country`);
  }
  return {
    website,
    country,
    source: parseEvidence(value['source'], `${label}.source`),
  };
}

function parseRelations(value: unknown, slug: string): ProductRelations | null {
  const label = `${slug}.relations`;
  if (value === null) return null;
  if (!isRecord(value)) throw new Error(`Catalog relations ${label} are malformed`);
  const series = value['series'];
  const family = value['family'];
  if (series !== null && typeof series !== 'string') {
    throw new Error(`Catalog relations ${label} have an invalid series`);
  }
  if (family !== null && typeof family !== 'string') {
    throw new Error(`Catalog relations ${label} have an invalid family`);
  }
  const previousSlug = value['previousSlug'];
  if (previousSlug !== null && !isProductSlug(previousSlug)) {
    throw new Error(`Catalog relations ${label} have an invalid previous slug`);
  }
  const variantSlugs = value['variantSlugs'];
  if (!isProductSlugArray(variantSlugs)) {
    throw new Error(`Catalog relations ${label} have invalid variant slugs`);
  }
  if (
    variantSlugs.includes(slug) ||
    (previousSlug !== null && (previousSlug === slug || variantSlugs.includes(previousSlug))) ||
    new Set(variantSlugs).size !== variantSlugs.length
  ) {
    throw new Error(`Catalog relations ${label} contain conflicting product slugs`);
  }
  return {
    series,
    family,
    previousSlug,
    variantSlugs: [...variantSlugs],
    source: parseEvidence(value['source'], `${label}.source`),
  };
}

function parseEnrichment(value: unknown, slug: string): ProductEnrichment {
  const label = `${slug}.enrichment`;
  if (!isRecord(value) || !isRecord(value['positions'])) {
    throw new Error(`Catalog enrichment ${label} is malformed`);
  }
  const positions = Object.fromEntries(
    Object.entries(value['positions']).map(([key, position]) => [
      key,
      parsePosition(position, `${label}.positions.${key}`),
    ]),
  );
  const leaders = value['leaders'];
  const relatedSlugs = value['relatedSlugs'];
  if (!isStringArray(leaders)) throw new Error(`Catalog enrichment ${label} has invalid leaders`);
  if (
    !isProductSlugArray(relatedSlugs) ||
    relatedSlugs.length > 3 ||
    relatedSlugs.includes(slug) ||
    new Set(relatedSlugs).size !== relatedSlugs.length
  ) {
    throw new Error(`Catalog enrichment ${label} has invalid related slugs`);
  }
  return { positions, leaders: [...leaders], relatedSlugs: [...relatedSlugs] };
}

function parsePosition(value: unknown, label: string): ProductEnrichment['positions'][string] {
  if (!isRecord(value)) throw new Error(`Catalog position ${label} is malformed`);
  const positionValue = value['value'];
  const min = value['min'];
  const max = value['max'];
  const count = value['count'];
  const lowerCount = value['lowerCount'];
  const equalCount = value['equalCount'];
  const percentile = value['percentile'];
  if (
    !isFiniteNumber(positionValue) ||
    !isFiniteNumber(min) ||
    !isFiniteNumber(max) ||
    min > max ||
    positionValue < min ||
    positionValue > max ||
    !isPositiveInteger(count) ||
    !isNonnegativeInteger(lowerCount) ||
    !isPositiveInteger(equalCount) ||
    lowerCount + equalCount > count ||
    !isFiniteNumber(percentile) ||
    percentile < 0 ||
    percentile > 100
  ) {
    throw new Error(`Catalog position ${label} has invalid values`);
  }
  return { value: positionValue, min, max, count, lowerCount, equalCount, percentile };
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

function uniqueColumn(result: QueryResult, name: string): number {
  const matches = result.columns.flatMap((column, index) => (column === name ? [index] : []));
  if (matches.length !== 1) throw new Error(`Catalog query must return one ${name} column`);
  const index = matches[0];
  if (index === undefined) throw new Error(`Catalog ${name} column is missing`);
  return index;
}

function assertRowWidth(result: QueryResult, row: readonly SqlValue[], index: number): void {
  if (row.length !== result.columns.length) {
    throw new Error(`Catalog query row ${index.toString()} does not match its columns`);
  }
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

function isProductSlugArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(isProductSlug);
}

function isProductSlug(value: unknown): value is string {
  return typeof value === 'string' && /^[a-z0-9-]{1,96}$/.test(value);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isPositiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

function isNonnegativeInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
