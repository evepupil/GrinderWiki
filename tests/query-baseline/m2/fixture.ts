import Database from 'better-sqlite3';
import { existsSync, mkdirSync, statSync } from 'node:fs';
import { dirname } from 'node:path';
import { normalizeSearchName, type Unit } from '@wiki-forge/catalog';

export const M2_SCHEMA_VERSION = 1;
export const M2_FIXTURE_MARKER = 'wiki-forge-m2-catalog-fixture';
export const M2_DEFAULT_ROW_COUNT = 60_000;
export const M2_PAGE_SIZE = 4096;

export interface BrandDefinition {
  readonly name: string;
  readonly code: string;
}

/** 30 deterministic synthetic brands; codes stay unique so model/alias values are unique. */
export const BRANDS: readonly BrandDefinition[] = [
  { name: 'Aurora', code: 'AUR' },
  { name: 'Basalt', code: 'BAS' },
  { name: 'Cobalt', code: 'COB' },
  { name: 'Driftwood', code: 'DRI' },
  { name: 'Ember', code: 'EMB' },
  { name: 'Fjord', code: 'FJO' },
  { name: 'Granite', code: 'GRA' },
  { name: 'Halcyon', code: 'HAL' },
  { name: 'Ironwood', code: 'IRO' },
  { name: 'Juniper', code: 'JUN' },
  { name: 'Kestrel', code: 'KES' },
  { name: 'Lumen', code: 'LUM' },
  { name: 'Meridian', code: 'MER' },
  { name: 'Nimbus', code: 'NIM' },
  { name: 'Obsidian', code: 'OBS' },
  { name: 'Pinnacle', code: 'PIN' },
  { name: 'Quartz', code: 'QUA' },
  { name: 'Ridge', code: 'RID' },
  { name: 'Sable', code: 'SAB' },
  { name: 'Tempest', code: 'TEM' },
  { name: 'Umbra', code: 'UMB' },
  { name: 'Vantage', code: 'VAN' },
  { name: 'Willow', code: 'WIL' },
  { name: 'Xenon', code: 'XEN' },
  { name: 'Yarrow', code: 'YAR' },
  { name: 'Zephyr', code: 'ZEP' },
  { name: 'Alder', code: 'ALD' },
  { name: 'Birch', code: 'BIR' },
  { name: 'Cedar', code: 'CED' },
  { name: 'Dogwood', code: 'DOG' },
];

const BURR_DIAMETERS = [38, 40, 48, 54, 64, 83] as const;
const BURR_SHAPES = ['flat', 'conical'] as const;
const BURR_MATERIALS = ['stainless steel', 'hardened steel'] as const;
const ADJUSTMENTS = ['stepped', 'stepless'] as const;
const POWER_WATTS = [120, 150, 180, 240, 300, 400] as const;

export interface CatalogProductRecord {
  readonly id: number;
  readonly slug: string;
  readonly brand: string;
  readonly brandCode: string;
  readonly model: string;
  readonly aliases: readonly string[];
  readonly availability: 'available' | 'discontinued';
  readonly grinderType: 'electric' | 'manual';
  readonly burrShape: 'flat' | 'conical';
  readonly burrDiameterMm: number;
  readonly burrMaterial: string;
  readonly adjustment: 'stepped' | 'stepless';
  readonly weightG: number;
  readonly capacityG: number;
  readonly lengthMm: number;
  readonly widthMm: number;
  readonly heightMm: number;
  readonly powerW: number | null;
  readonly rpm: number | null;
  readonly scaleDosing: boolean | null;
  readonly brewMethods: readonly string[];
  readonly releaseYear: number;
}

function padId(id: number): string {
  return String(id).padStart(6, '0');
}

/** Deterministic product generator: same id always yields the same record. */
export function generateCatalogProduct(id: number): CatalogProductRecord {
  if (!Number.isSafeInteger(id) || id < 1) {
    throw new RangeError('Catalog product id must be a positive safe integer');
  }

  const brand = BRANDS[(id - 1) % BRANDS.length];
  if (brand === undefined) throw new Error('Brand table must not be empty');

  const padded = padId(id);
  const grinderType: 'electric' | 'manual' = id % 5 === 0 || id % 5 === 1 ? 'manual' : 'electric';
  const brewMethods: string[] = [];
  if (id % 3 === 0) brewMethods.push('espresso');
  if (id % 3 === 1) brewMethods.push('filter');
  if (id % 3 === 2) brewMethods.push('French press');
  if (id % 5 === 0) brewMethods.push('AeroPress');
  if (id % 7 === 0) brewMethods.push('cold brew');

  return {
    id,
    slug: `${brand.code.toLowerCase()}-${padded}`,
    brand: brand.name,
    brandCode: brand.code,
    model: `${brand.code}-${padded}`,
    aliases: [`${brand.code}${padded}`, `${brand.name} ${padded}`],
    availability: id % 7 === 0 ? 'discontinued' : 'available',
    grinderType,
    burrShape: BURR_SHAPES[(id - 1) % BURR_SHAPES.length] ?? 'flat',
    burrDiameterMm: BURR_DIAMETERS[(id - 1) % BURR_DIAMETERS.length] ?? 38,
    burrMaterial: BURR_MATERIALS[(id - 1) % BURR_MATERIALS.length] ?? 'stainless steel',
    adjustment: ADJUSTMENTS[(id - 1) % ADJUSTMENTS.length] ?? 'stepped',
    weightG: grinderType === 'manual' ? 350 + ((id * 29) % 900) : 1800 + ((id * 37) % 2600),
    capacityG: grinderType === 'manual' ? 25 + ((id * 7) % 60) : 200 + ((id * 13) % 500),
    lengthMm: 120 + ((id * 11) % 300),
    widthMm: 80 + ((id * 7) % 160),
    heightMm: 180 + ((id * 13) % 280),
    powerW: grinderType === 'electric' ? (POWER_WATTS[(id - 1) % POWER_WATTS.length] ?? 120) : null,
    rpm: grinderType === 'electric' ? 300 + ((id * 17) % 1200) : null,
    scaleDosing: id % 10 === 0 ? null : id % 4 !== 0,
    brewMethods,
    releaseYear: 2015 + ((id * 7) % 11),
  };
}

interface SourceEvidence {
  readonly url: string;
  readonly title: string;
  readonly retrievedAt: string;
  readonly excerpt: string;
}

interface ProductFact {
  readonly value: string | number | boolean | readonly string[];
  readonly unit: Unit;
  readonly sources: readonly SourceEvidence[];
}

function brandPath(product: CatalogProductRecord): string {
  return `https://example.invalid/brands/${product.brand.toLowerCase()}/products/${product.slug}`;
}

function evidence(product: CatalogProductRecord, label: string, valueText: string): SourceEvidence {
  return {
    url: brandPath(product),
    title: `${product.brand} ${product.model} official product page`,
    retrievedAt: '2025-02-01T00:00:00.000Z',
    excerpt: `Official product listing states ${label}: ${valueText}.`,
  };
}

function fact(
  product: CatalogProductRecord,
  label: string,
  value: string | number | boolean | readonly string[],
  unit: Unit,
): ProductFact {
  const valueText = Array.isArray(value) ? value.join(', ') : String(value);
  return { value, unit, sources: [evidence(product, label, valueText)] };
}

/** Builds the public product document (JSON) for a generated record. */
export function buildPublicDocument(product: CatalogProductRecord): Record<string, unknown> {
  const facts: Record<string, ProductFact> = {
    grinder_type: fact(product, 'grinder type', product.grinderType, null),
    burr_shape: fact(product, 'burr shape', product.burrShape, null),
    burr_diameter: fact(product, 'burr diameter', product.burrDiameterMm, 'mm'),
    burr_material: fact(product, 'burr material', product.burrMaterial, null),
    adjustment: fact(product, 'adjustment', product.adjustment, null),
    capacity: fact(product, 'hopper capacity', product.capacityG, 'g'),
    weight: fact(product, 'product weight', product.weightG, 'g'),
    length: fact(product, 'length', product.lengthMm, 'mm'),
    width: fact(product, 'width', product.widthMm, 'mm'),
    height: fact(product, 'height', product.heightMm, 'mm'),
    release_year: fact(product, 'release year', product.releaseYear, 'year'),
    brew_methods: fact(product, 'compatible brew methods', product.brewMethods, null),
  };
  if (product.powerW !== null) facts['power'] = fact(product, 'rated power', product.powerW, 'W');
  if (product.rpm !== null) facts['rpm'] = fact(product, 'burr speed', product.rpm, 'rpm');
  if (product.scaleDosing !== null) {
    facts['scale_dosing'] = fact(product, 'scale dosing support', product.scaleDosing, null);
  }

  const availabilitySource = evidence(product, 'availability', product.availability);

  return {
    id: product.id,
    slug: product.slug,
    brand: product.brand,
    model: product.model,
    aliases: [...product.aliases],
    officialUrl: brandPath(product),
    marketEvidence: evidence(product, 'US market listing', 'available in the United States'),
    availability: product.availability,
    availabilitySource,
    facts,
    images: [],
  };
}

interface ParameterColumns {
  readonly numberValue: number | null;
  readonly rangeMin: number | null;
  readonly rangeMax: number | null;
  readonly textValue: string | null;
}

function parameterColumns(value: ProductFact['value']): ParameterColumns {
  if (typeof value === 'number') {
    return { numberValue: value, rangeMin: null, rangeMax: null, textValue: null };
  }
  if (typeof value === 'string') {
    return { numberValue: null, rangeMin: null, rangeMax: null, textValue: value };
  }
  if (typeof value === 'boolean') {
    return { numberValue: null, rangeMin: null, rangeMax: null, textValue: JSON.stringify(value) };
  }
  return { numberValue: null, rangeMin: null, rangeMax: null, textValue: JSON.stringify(value) };
}

export interface CatalogFixtureInfo {
  readonly path: string;
  readonly rowCount: number;
  readonly sizeBytes: number;
  readonly sizeMiB: number;
  readonly pageSize: number;
  readonly schemaVersion: number;
}

export interface CatalogFixtureOptions {
  readonly rowCount?: number;
}

function createM2Indexes(database: Database.Database): void {
  database.exec(`
    CREATE INDEX IF NOT EXISTS products_brand_availability_idx
      ON products(brand, availability);
    CREATE INDEX IF NOT EXISTS products_lookup_idx
      ON products(slug, availability, brand, model);
    CREATE INDEX IF NOT EXISTS products_availability_brand_idx
      ON products(availability, brand, slug, model);
    CREATE INDEX IF NOT EXISTS products_brand_lookup_idx
      ON products(brand, availability, slug, model);
    CREATE INDEX IF NOT EXISTS parameters_sort_value_product_idx
      ON parameters(key, COALESCE(number_value, range_min), product_slug);
    CREATE INDEX IF NOT EXISTS parameters_bounds_idx
      ON parameters(key, COALESCE(range_max, number_value), COALESCE(range_min, number_value), product_slug);
    CREATE INDEX IF NOT EXISTS parameters_product_key_values_idx
      ON parameters(product_slug, key, number_value, range_min, range_max);
  `);
}

function readRecognizedFixture(databasePath: string, expectedRowCount: number): CatalogFixtureInfo {
  const database = new Database(databasePath, { readonly: true, fileMustExist: true });
  try {
    const metadataExists = database
      .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'm2_fixture_metadata'")
      .get();
    if (!metadataExists)
      throw new Error(`Refusing to replace unrecognized database: ${databasePath}`);

    const metadata = database.prepare('SELECT key, value FROM m2_fixture_metadata').all() as {
      key: string;
      value: string;
    }[];
    const values = new Map(metadata.map(({ key, value }) => [key, value]));
    if (
      values.get('fixture_marker') !== M2_FIXTURE_MARKER ||
      values.get('schema_version') !== String(M2_SCHEMA_VERSION)
    ) {
      throw new Error(`Existing database is not a compatible M2 catalog fixture: ${databasePath}`);
    }

    const productCount = (
      database.prepare('SELECT COUNT(*) AS count FROM products').get() as { count: number }
    ).count;
    if (values.get('row_count') !== String(expectedRowCount) || productCount !== expectedRowCount) {
      throw new Error(`Existing M2 catalog fixture has an unexpected row count: ${databasePath}`);
    }
    const pageSize = Number(database.pragma('page_size', { simple: true }));
    return {
      path: databasePath,
      rowCount: expectedRowCount,
      sizeBytes: statSync(databasePath).size,
      sizeMiB: Number((statSync(databasePath).size / 1024 / 1024).toFixed(3)),
      pageSize,
      schemaVersion: M2_SCHEMA_VERSION,
    };
  } catch (error) {
    if (error instanceof Error && error.message.includes(databasePath)) throw error;
    throw new Error(`Refusing to replace unrecognized database: ${databasePath}`, { cause: error });
  } finally {
    database.close();
  }
}

export function createCatalogFixture(
  databasePath: string,
  options: CatalogFixtureOptions = {},
): CatalogFixtureInfo {
  const rowCount = options.rowCount ?? M2_DEFAULT_ROW_COUNT;
  if (!Number.isSafeInteger(rowCount) || rowCount < 0) {
    throw new RangeError('Catalog fixture rowCount must be a non-negative safe integer');
  }
  if (existsSync(databasePath)) {
    readRecognizedFixture(databasePath, rowCount);
    const existing = new Database(databasePath, { fileMustExist: true });
    try {
      createM2Indexes(existing);
    } finally {
      existing.close();
    }
    return readRecognizedFixture(databasePath, rowCount);
  }

  mkdirSync(dirname(databasePath), { recursive: true });
  const database = new Database(databasePath);
  try {
    database.pragma('page_size = 4096');
    database.pragma('journal_mode = DELETE');
    database.pragma('synchronous = NORMAL');
    database.exec(`
      CREATE TABLE m2_fixture_metadata (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
      INSERT INTO m2_fixture_metadata (key, value) VALUES
        ('fixture_marker', '${M2_FIXTURE_MARKER}'),
        ('schema_version', '${String(M2_SCHEMA_VERSION)}'),
        ('row_count', '${String(rowCount)}'),
        ('page_size', '${String(M2_PAGE_SIZE)}');

      CREATE TABLE products (
        slug TEXT PRIMARY KEY NOT NULL,
        brand TEXT NOT NULL,
        model TEXT NOT NULL,
        availability TEXT NOT NULL,
        document TEXT NOT NULL
      );
      CREATE TABLE parameters (
        product_slug TEXT NOT NULL REFERENCES products(slug) ON DELETE CASCADE,
        key TEXT NOT NULL,
        number_value REAL,
        range_min REAL,
        range_max REAL,
        text_value TEXT,
        PRIMARY KEY (product_slug, key),
        CHECK (range_min IS NULL OR range_max IS NULL OR range_min <= range_max)
      );
      CREATE VIRTUAL TABLE products_fts USING fts5(
        slug UNINDEXED,
        brand,
        model,
        aliases
      );
      CREATE INDEX products_brand_availability_idx
        ON products(brand, availability);
      CREATE INDEX products_lookup_idx
        ON products(slug, availability, brand, model);
      CREATE INDEX products_availability_brand_idx
        ON products(availability, brand, slug, model);
      CREATE INDEX products_brand_lookup_idx
        ON products(brand, availability, slug, model);
      CREATE UNIQUE INDEX products_slug_unique_idx ON products(slug);
      CREATE INDEX parameters_sort_value_product_idx
        ON parameters(key, COALESCE(number_value, range_min), product_slug);
      CREATE TABLE product_names (
        product_slug TEXT NOT NULL REFERENCES products(slug) ON DELETE CASCADE,
        name TEXT NOT NULL,
        normalized TEXT NOT NULL,
        PRIMARY KEY (product_slug, normalized)
      );
      CREATE INDEX product_names_normalized_product_idx
        ON product_names(normalized, product_slug);
      CREATE TABLE parameter_options (
        product_slug TEXT NOT NULL REFERENCES products(slug) ON DELETE CASCADE,
        key TEXT NOT NULL,
        value TEXT NOT NULL,
        PRIMARY KEY (product_slug, key, value)
      );
      CREATE INDEX parameter_options_key_value_product_idx
        ON parameter_options(key, value, product_slug);
    `);

    const insertProduct = database.prepare(`
      INSERT INTO products (slug, brand, model, availability, document)
      VALUES (@slug, @brand, @model, @availability, @document)
    `);
    const insertParameter = database.prepare(`
      INSERT INTO parameters (product_slug, key, number_value, range_min, range_max, text_value)
      VALUES (@productSlug, @key, @numberValue, @rangeMin, @rangeMax, @textValue)
    `);
    const insertOption = database.prepare(`
      INSERT INTO parameter_options (product_slug, key, value)
      VALUES (@productSlug, @key, @value)
    `);
    const insertName = database.prepare(`
      INSERT INTO product_names (product_slug, name, normalized)
      VALUES (@productSlug, @name, @normalized)
    `);
    const insertFts = database.prepare(`
      INSERT INTO products_fts (slug, brand, model, aliases)
      VALUES (@slug, @brand, @model, @aliases)
    `);

    const insertRows = database.transaction(() => {
      for (let id = 1; id <= rowCount; id += 1) {
        const product = generateCatalogProduct(id);
        const document = buildPublicDocument(product);
        insertProduct.run({
          slug: product.slug,
          brand: product.brand,
          model: product.model,
          availability: product.availability,
          document: JSON.stringify(document),
        });
        insertFts.run({
          slug: product.slug,
          brand: product.brand,
          model: product.model,
          aliases: product.aliases.join(' '),
        });

        const facts = document['facts'];
        if (typeof facts !== 'object' || facts === null) {
          throw new Error('Generated document has no facts record');
        }
        for (const [key, rawFact] of Object.entries(facts)) {
          const factValue = (rawFact as { value: ProductFact['value'] }).value;
          insertParameter.run({
            productSlug: product.slug,
            key,
            ...parameterColumns(factValue),
          });

          if (typeof factValue === 'string') {
            insertOption.run({ productSlug: product.slug, key, value: factValue });
          } else if (typeof factValue === 'boolean') {
            insertOption.run({
              productSlug: product.slug,
              key,
              value: factValue ? 'true' : 'false',
            });
          } else if (Array.isArray(factValue)) {
            for (const option of factValue) {
              if (typeof option === 'string') {
                insertOption.run({ productSlug: product.slug, key, value: option });
              }
            }
          }
        }

        const names = [
          product.model,
          `${product.brand} ${product.model}`,
          ...product.aliases,
          product.brand,
        ];
        const seen = new Set<string>();
        for (const name of names) {
          if (name.trim().length === 0) continue;
          const normalized = normalizeSearchName(name);
          if (normalized.length === 0 || seen.has(normalized)) continue;
          seen.add(normalized);
          insertName.run({ productSlug: product.slug, name, normalized });
        }
      }
    });
    insertRows();
    createM2Indexes(database);
    database.prepare("INSERT INTO products_fts (products_fts) VALUES ('optimize')").run();
    database.pragma('optimize');
  } finally {
    database.close();
  }

  const sizeBytes = statSync(databasePath).size;
  const reopened = new Database(databasePath, { readonly: true, fileMustExist: true });
  let pageSize: number;
  try {
    pageSize = Number(reopened.pragma('page_size', { simple: true }));
  } finally {
    reopened.close();
  }
  return {
    path: databasePath,
    rowCount,
    sizeBytes,
    sizeMiB: Number((sizeBytes / 1024 / 1024).toFixed(3)),
    pageSize,
    schemaVersion: M2_SCHEMA_VERSION,
  };
}
