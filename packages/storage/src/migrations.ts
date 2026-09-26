import type DatabaseConstructor from 'better-sqlite3';

type Database = DatabaseConstructor.Database;

export const SCHEMA_VERSION = 2;
export const APPLICATION_ID = 1_464_225_073;

const PRODUCT_METADATA_SQL = `
  CREATE TABLE product_metadata (
    product_slug TEXT NOT NULL REFERENCES products(slug) ON DELETE CASCADE,
    key TEXT NOT NULL CHECK (key IN ('brandInfo', 'relations')),
    value_json TEXT NOT NULL,
    PRIMARY KEY (product_slug, key)
  );
`;

const SCHEMA_SQL = `
  CREATE TABLE catalog_metadata (
    singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
    site_id TEXT NOT NULL,
    schema_version INTEGER NOT NULL CHECK (schema_version = ${String(SCHEMA_VERSION)})
  );

  CREATE TABLE brands (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL UNIQUE
  );

  CREATE TABLE sources (
    id INTEGER PRIMARY KEY,
    url TEXT NOT NULL,
    title TEXT NOT NULL,
    retrieved_at TEXT NOT NULL,
    excerpt TEXT NOT NULL
  );

  CREATE TABLE products (
    slug TEXT PRIMARY KEY,
    brand_id INTEGER NOT NULL REFERENCES brands(id),
    model TEXT NOT NULL,
    aliases_json TEXT NOT NULL,
    official_url TEXT NOT NULL,
    availability TEXT NOT NULL CHECK (availability IN ('available', 'discontinued', 'unknown'))
  );

  ${PRODUCT_METADATA_SQL}

  CREATE TABLE product_sources (
    product_slug TEXT NOT NULL REFERENCES products(slug) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK (role IN ('market', 'availability')),
    source_id INTEGER NOT NULL REFERENCES sources(id),
    PRIMARY KEY (product_slug, role)
  );

  CREATE TABLE parameters (
    id INTEGER PRIMARY KEY,
    product_slug TEXT NOT NULL REFERENCES products(slug) ON DELETE CASCADE,
    key TEXT NOT NULL,
    value_type TEXT NOT NULL CHECK (value_type IN ('number', 'text', 'boolean', 'enum', 'multiselect')),
    value_json TEXT NOT NULL,
    unit TEXT,
    number_value REAL,
    range_min REAL,
    range_max REAL,
    text_value TEXT,
    boolean_value INTEGER CHECK (boolean_value IN (0, 1)),
    UNIQUE (product_slug, key)
  );

  CREATE INDEX parameters_key_number ON parameters(key, number_value);

  CREATE TABLE parameter_sources (
    parameter_id INTEGER NOT NULL REFERENCES parameters(id) ON DELETE CASCADE,
    ordinal INTEGER NOT NULL,
    source_id INTEGER NOT NULL REFERENCES sources(id),
    PRIMARY KEY (parameter_id, ordinal)
  );

  CREATE TABLE unresolved_candidates (
    id INTEGER PRIMARY KEY,
    product_slug TEXT NOT NULL REFERENCES products(slug) ON DELETE CASCADE,
    key TEXT NOT NULL,
    ordinal INTEGER NOT NULL,
    value_json TEXT NOT NULL,
    unit TEXT,
    UNIQUE (product_slug, key, ordinal)
  );

  CREATE TABLE candidate_sources (
    candidate_id INTEGER NOT NULL REFERENCES unresolved_candidates(id) ON DELETE CASCADE,
    ordinal INTEGER NOT NULL,
    source_id INTEGER NOT NULL REFERENCES sources(id),
    PRIMARY KEY (candidate_id, ordinal)
  );

  CREATE TABLE product_images (
    id INTEGER PRIMARY KEY,
    product_slug TEXT NOT NULL REFERENCES products(slug) ON DELETE CASCADE,
    ordinal INTEGER NOT NULL,
    bytes BLOB NOT NULL,
    mime_type TEXT NOT NULL CHECK (mime_type IN ('image/jpeg', 'image/png', 'image/webp', 'image/avif')),
    sha256 TEXT NOT NULL,
    width INTEGER NOT NULL CHECK (width > 0),
    height INTEGER NOT NULL CHECK (height > 0),
    alt TEXT NOT NULL,
    source_id INTEGER NOT NULL REFERENCES sources(id),
    UNIQUE (product_slug, ordinal)
  );
`;

const REQUIRED_COLUMNS: Readonly<Record<string, readonly string[]>> = {
  catalog_metadata: ['singleton', 'site_id', 'schema_version'],
  brands: ['id', 'name'],
  sources: ['id', 'url', 'title', 'retrieved_at', 'excerpt'],
  products: ['slug', 'brand_id', 'model', 'aliases_json', 'official_url', 'availability'],
  product_sources: ['product_slug', 'role', 'source_id'],
  parameters: [
    'id',
    'product_slug',
    'key',
    'value_type',
    'value_json',
    'unit',
    'number_value',
    'range_min',
    'range_max',
    'text_value',
    'boolean_value',
  ],
  parameter_sources: ['parameter_id', 'ordinal', 'source_id'],
  unresolved_candidates: ['id', 'product_slug', 'key', 'ordinal', 'value_json', 'unit'],
  candidate_sources: ['candidate_id', 'ordinal', 'source_id'],
  product_images: [
    'id',
    'product_slug',
    'ordinal',
    'bytes',
    'mime_type',
    'sha256',
    'width',
    'height',
    'alt',
    'source_id',
  ],
};

const METADATA_COLUMNS: readonly string[] = ['product_slug', 'key', 'value_json'];

interface MetadataRow {
  readonly site_id: string;
  readonly schema_version: number;
}

export function initializeSchema(database: Database, siteId: string): void {
  const initialize = database.transaction(() => {
    database.exec(SCHEMA_SQL);
    database
      .prepare('INSERT INTO catalog_metadata (singleton, site_id, schema_version) VALUES (1, ?, ?)')
      .run(siteId, SCHEMA_VERSION);
    database.pragma(`application_id = ${String(APPLICATION_ID)}`);
    database.pragma(`user_version = ${String(SCHEMA_VERSION)}`);
  });

  initialize();
  verifySchema(database, siteId);
}

export function verifySchema(database: Database, siteId: string): void {
  const applicationId = database.prepare('PRAGMA application_id').get() as
    { readonly application_id: number } | undefined;
  const userVersion = database.prepare('PRAGMA user_version').get() as
    { readonly user_version: number } | undefined;

  if (applicationId?.application_id !== APPLICATION_ID) {
    throw new Error('Database has an unsupported SQLite application id');
  }
  const schemaVersion = userVersion?.user_version;
  if (schemaVersion !== 1 && schemaVersion !== SCHEMA_VERSION) {
    throw new Error(`Database schema version must be 1 or ${String(SCHEMA_VERSION)}`);
  }

  const tables = database.prepare("SELECT name FROM sqlite_schema WHERE type = 'table'").all() as {
    readonly name: string;
  }[];
  const tableNames = new Set(tables.map((table) => table.name));
  const requiredColumns =
    schemaVersion === SCHEMA_VERSION
      ? { ...REQUIRED_COLUMNS, product_metadata: METADATA_COLUMNS }
      : REQUIRED_COLUMNS;

  for (const [tableName, columns] of Object.entries(requiredColumns)) {
    if (!tableNames.has(tableName)) {
      throw new Error(`Database is missing required table: ${tableName}`);
    }

    const tableColumns = database.pragma(`table_info('${tableName}')`) as {
      readonly name: string;
    }[];
    const columnNames = new Set(tableColumns.map((column) => column.name));
    for (const column of columns) {
      if (!columnNames.has(column)) {
        throw new Error(`Database table ${tableName} is missing required column: ${column}`);
      }
    }
  }

  const metadata = database
    .prepare('SELECT site_id, schema_version FROM catalog_metadata WHERE singleton = 1')
    .get() as MetadataRow | undefined;
  if (metadata === undefined) {
    throw new Error('Database metadata is missing');
  }
  if (metadata.site_id !== siteId) {
    throw new Error(`Database belongs to site "${metadata.site_id}", not "${siteId}"`);
  }
  if (metadata.schema_version !== schemaVersion) {
    throw new Error(
      `Database metadata version does not match schema version ${String(schemaVersion)}`,
    );
  }

  const integrity = database.prepare('PRAGMA integrity_check').all() as {
    readonly integrity_check: string;
  }[];
  if (integrity.length !== 1 || integrity[0]?.integrity_check !== 'ok') {
    throw new Error('SQLite database failed integrity_check');
  }
  const foreignKeyViolations = database.prepare('PRAGMA foreign_key_check').all();
  if (foreignKeyViolations.length > 0) {
    throw new Error('SQLite database contains foreign key violations');
  }
}

export function upgradeSchema(
  database: Database,
  siteId: string,
  beforeMigration?: () => void,
): void {
  const userVersion = database.prepare('PRAGMA user_version').get() as
    { readonly user_version: number } | undefined;
  if (userVersion?.user_version !== 1) {
    verifySchema(database, siteId);
    return;
  }

  verifySchema(database, siteId);
  beforeMigration?.();
  const migrate = database.transaction(() => {
    database.exec(PRODUCT_METADATA_SQL);
    database.exec(`
      ALTER TABLE catalog_metadata RENAME TO catalog_metadata_v1;
      CREATE TABLE catalog_metadata (
        singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
        site_id TEXT NOT NULL,
        schema_version INTEGER NOT NULL CHECK (schema_version = ${String(SCHEMA_VERSION)})
      );
      INSERT INTO catalog_metadata (singleton, site_id, schema_version)
      SELECT singleton, site_id, ${String(SCHEMA_VERSION)} FROM catalog_metadata_v1;
      DROP TABLE catalog_metadata_v1;
    `);
    database.pragma(`user_version = ${String(SCHEMA_VERSION)}`);
  });

  migrate.immediate();
  verifySchema(database, siteId);
}
