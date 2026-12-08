import type DatabaseConstructor from "better-sqlite3";
import { countryCodeFromName } from "@wiki-forge/catalog";

type Database = DatabaseConstructor.Database;

// 主库的表结构和版本升级。版本 1 是旧版最早的结构；2 加了产品附加信息；
// 3 给来源加上类别（官方、零售商、新闻稿），给品牌加上官网、国家和来源；
// 4 品牌国家从英文国家名改成两位国家代码（例如 Italy → IT），认不出来的清空等重收；
// 5 加品牌标志图（横版标志和方形小图标）；
// 6 给各表引用来源的列加索引：每次入库都要清一遍没人用的来源，没有索引时要逐行读图片表，主库一大就很慢；
// 7 来源类别多一种测评（review，功能 1.5）：SQLite 改不了检查约束，来源表整表重建，编号原样保留。
// 旧库打开写入时按顺序升级，升级前由调用方先做一份升级备份。

export const SCHEMA_VERSION = 7;
export const APPLICATION_ID = 1_464_225_073;

const PRODUCT_METADATA_SQL = `
  CREATE TABLE product_metadata (
    product_slug TEXT NOT NULL REFERENCES products(slug) ON DELETE CASCADE,
    key TEXT NOT NULL CHECK (key IN ('brandInfo', 'relations')),
    value_json TEXT NOT NULL,
    PRIMARY KEY (product_slug, key)
  );
`;

const BRAND_IMAGES_SQL = `
  CREATE TABLE brand_images (
    brand_id INTEGER NOT NULL REFERENCES brands(id) ON DELETE CASCADE,
    role TEXT NOT NULL CHECK (role IN ('logo', 'icon')),
    bytes BLOB NOT NULL,
    mime_type TEXT NOT NULL CHECK (mime_type IN ('image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/svg+xml')),
    sha256 TEXT NOT NULL,
    width INTEGER NOT NULL CHECK (width > 0),
    height INTEGER NOT NULL CHECK (height > 0),
    source_id INTEGER NOT NULL REFERENCES sources(id),
    PRIMARY KEY (brand_id, role)
  );
`;

/** 清没人用的来源时按这些列查，每列一个索引。 */
const SOURCE_INDEXES_SQL = `
  CREATE INDEX IF NOT EXISTS product_sources_source ON product_sources(source_id);
  CREATE INDEX IF NOT EXISTS parameter_sources_source ON parameter_sources(source_id);
  CREATE INDEX IF NOT EXISTS candidate_sources_source ON candidate_sources(source_id);
  CREATE INDEX IF NOT EXISTS product_images_source ON product_images(source_id);
  CREATE INDEX IF NOT EXISTS brands_source ON brands(source_id);
  CREATE INDEX IF NOT EXISTS brand_images_source ON brand_images(source_id);
`;

function metadataTableSql(version: number): string {
  return `
    CREATE TABLE catalog_metadata (
      singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
      site_id TEXT NOT NULL,
      schema_version INTEGER NOT NULL CHECK (schema_version = ${String(version)})
    );
  `;
}

const SCHEMA_SQL = `
  ${metadataTableSql(SCHEMA_VERSION)}

  CREATE TABLE sources (
    id INTEGER PRIMARY KEY,
    url TEXT NOT NULL,
    title TEXT NOT NULL,
    retrieved_at TEXT NOT NULL,
    excerpt TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'official' CHECK (kind IN ('official', 'retailer', 'press', 'review'))
  );

  CREATE TABLE brands (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    website TEXT,
    country TEXT,
    source_id INTEGER REFERENCES sources(id)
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

  ${BRAND_IMAGES_SQL}

  ${SOURCE_INDEXES_SQL}
`;

/** 品牌国家改存两位代码；主库里已有的英文国家名逐个换过去。 */
export function convertBrandCountries(database: Database): void {
  const rows = database.prepare("SELECT id, country FROM brands WHERE country IS NOT NULL").all() as {
    readonly id: number;
    readonly country: string;
  }[];
  const update = database.prepare("UPDATE brands SET country = ? WHERE id = ?");
  for (const row of rows) update.run(countryCodeFromName(row.country), row.id);
}

/**
 * 版本 7：来源类别多一种测评（review）。检查约束只能整表重建：建新表、原样搬数据（编号不变，
 * 引用来源的各表不用动）、删旧表、新表改名。删旧表时外键检查要关着，由 upgradeSchema 关和开。
 */
const SOURCES_WITH_REVIEW_SQL = `
  CREATE TABLE sources_rebuilt (
    id INTEGER PRIMARY KEY,
    url TEXT NOT NULL,
    title TEXT NOT NULL,
    retrieved_at TEXT NOT NULL,
    excerpt TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'official' CHECK (kind IN ('official', 'retailer', 'press', 'review'))
  );
  INSERT INTO sources_rebuilt (id, url, title, retrieved_at, excerpt, kind)
    SELECT id, url, title, retrieved_at, excerpt, kind FROM sources;
  DROP TABLE sources;
  ALTER TABLE sources_rebuilt RENAME TO sources;
`;

/** 每个版本升级要做的事，键是升级到的版本：一段 SQL，或一段要读数据再改的程序。 */
const UPGRADES: Readonly<Record<number, string | ((database: Database) => void)>> = {
  2: PRODUCT_METADATA_SQL,
  3: `
    ALTER TABLE sources ADD COLUMN kind TEXT NOT NULL DEFAULT 'official'
      CHECK (kind IN ('official', 'retailer', 'press'));
    ALTER TABLE brands ADD COLUMN website TEXT;
    ALTER TABLE brands ADD COLUMN country TEXT;
    ALTER TABLE brands ADD COLUMN source_id INTEGER REFERENCES sources(id);
  `,
  4: convertBrandCountries,
  5: BRAND_IMAGES_SQL,
  6: SOURCE_INDEXES_SQL,
  7: SOURCES_WITH_REVIEW_SQL,
};

/** 各版本必须有的表和列：版本 1 的基础上，后面的版本逐步加。 */
const BASE_COLUMNS: Readonly<Record<string, readonly string[]>> = {
  catalog_metadata: ["singleton", "site_id", "schema_version"],
  brands: ["id", "name"],
  sources: ["id", "url", "title", "retrieved_at", "excerpt"],
  products: ["slug", "brand_id", "model", "aliases_json", "official_url", "availability"],
  product_sources: ["product_slug", "role", "source_id"],
  parameters: [
    "id",
    "product_slug",
    "key",
    "value_type",
    "value_json",
    "unit",
    "number_value",
    "range_min",
    "range_max",
    "text_value",
    "boolean_value",
  ],
  parameter_sources: ["parameter_id", "ordinal", "source_id"],
  unresolved_candidates: ["id", "product_slug", "key", "ordinal", "value_json", "unit"],
  candidate_sources: ["candidate_id", "ordinal", "source_id"],
  product_images: [
    "id",
    "product_slug",
    "ordinal",
    "bytes",
    "mime_type",
    "sha256",
    "width",
    "height",
    "alt",
    "source_id",
  ],
};

function requiredColumns(version: number): Record<string, readonly string[]> {
  const columns: Record<string, readonly string[]> = { ...BASE_COLUMNS };
  if (version >= 2) columns["product_metadata"] = ["product_slug", "key", "value_json"];
  if (version >= 3) {
    columns["sources"] = [...(BASE_COLUMNS["sources"] ?? []), "kind"];
    columns["brands"] = [...(BASE_COLUMNS["brands"] ?? []), "website", "country", "source_id"];
  }
  if (version >= 5) {
    columns["brand_images"] = ["brand_id", "role", "bytes", "mime_type", "sha256", "width", "height", "source_id"];
  }
  return columns;
}

interface MetadataRow {
  readonly site_id: string;
  readonly schema_version: number;
}

function userVersion(database: Database): number | undefined {
  const row = database.prepare("PRAGMA user_version").get() as { readonly user_version: number } | undefined;
  return row?.user_version;
}

export function initializeSchema(database: Database, siteId: string): void {
  const initialize = database.transaction(() => {
    database.exec(SCHEMA_SQL);
    database
      .prepare("INSERT INTO catalog_metadata (singleton, site_id, schema_version) VALUES (1, ?, ?)")
      .run(siteId, SCHEMA_VERSION);
    database.pragma(`application_id = ${String(APPLICATION_ID)}`);
    database.pragma(`user_version = ${String(SCHEMA_VERSION)}`);
  });

  initialize();
  verifySchema(database, siteId);
}

/** 检查主库属于这个站、版本认得、表和列齐全、数据完整。旧版本也接受，由 upgradeSchema 升级。 */
export function verifySchema(database: Database, siteId: string): void {
  const applicationId = database.prepare("PRAGMA application_id").get() as
    { readonly application_id: number } | undefined;
  if (applicationId?.application_id !== APPLICATION_ID) {
    throw new Error("Database has an unsupported SQLite application id");
  }
  const schemaVersion = userVersion(database);
  if (
    schemaVersion === undefined ||
    !Number.isInteger(schemaVersion) ||
    schemaVersion < 1 ||
    schemaVersion > SCHEMA_VERSION
  ) {
    throw new Error(`Database schema version must be between 1 and ${String(SCHEMA_VERSION)}`);
  }

  const tables = database.prepare("SELECT name FROM sqlite_schema WHERE type = 'table'").all() as {
    readonly name: string;
  }[];
  const tableNames = new Set(tables.map((table) => table.name));

  for (const [tableName, columns] of Object.entries(requiredColumns(schemaVersion))) {
    if (!tableNames.has(tableName)) {
      throw new Error(`Database is missing required table: ${tableName}`);
    }
    const tableColumns = database.pragma(`table_info('${tableName}')`) as { readonly name: string }[];
    const columnNames = new Set(tableColumns.map((column) => column.name));
    for (const column of columns) {
      if (!columnNames.has(column)) {
        throw new Error(`Database table ${tableName} is missing required column: ${column}`);
      }
    }
  }

  const metadata = database
    .prepare("SELECT site_id, schema_version FROM catalog_metadata WHERE singleton = 1")
    .get() as MetadataRow | undefined;
  if (metadata === undefined) {
    throw new Error("Database metadata is missing");
  }
  if (metadata.site_id !== siteId) {
    throw new Error(`Database belongs to site "${metadata.site_id}", not "${siteId}"`);
  }
  if (metadata.schema_version !== schemaVersion) {
    throw new Error(`Database metadata version does not match schema version ${String(schemaVersion)}`);
  }

  const integrity = database.prepare("PRAGMA integrity_check").all() as { readonly integrity_check: string }[];
  if (integrity.length !== 1 || integrity[0]?.integrity_check !== "ok") {
    throw new Error("SQLite database failed integrity_check");
  }
  const foreignKeyViolations = database.prepare("PRAGMA foreign_key_check").all();
  if (foreignKeyViolations.length > 0) {
    throw new Error("SQLite database contains foreign key violations");
  }
}

/** 只读打开时要求已是最新版本，否则提示先用写入模式打开一次完成升级。 */
export function assertCurrentSchema(database: Database): void {
  if (userVersion(database) !== SCHEMA_VERSION) {
    throw new Error(
      `Database schema is older than version ${String(SCHEMA_VERSION)}; open it once for writing to upgrade`,
    );
  }
}

export function upgradeSchema(database: Database, siteId: string, beforeMigration?: () => void): void {
  verifySchema(database, siteId);
  const from = userVersion(database) ?? SCHEMA_VERSION;
  if (from === SCHEMA_VERSION) return;

  beforeMigration?.();
  const migrate = database.transaction(() => {
    for (let version = from + 1; version <= SCHEMA_VERSION; version += 1) {
      const upgrade = UPGRADES[version];
      if (upgrade === undefined) throw new Error(`No upgrade defined for schema version ${String(version)}`);
      if (typeof upgrade === "string") database.exec(upgrade);
      else upgrade(database);
    }
    // 版本号写在带检查约束的元信息表里，换版本要整表重建。
    database.exec(`
      ALTER TABLE catalog_metadata RENAME TO catalog_metadata_previous;
      ${metadataTableSql(SCHEMA_VERSION)}
      INSERT INTO catalog_metadata (singleton, site_id, schema_version)
      SELECT singleton, site_id, ${String(SCHEMA_VERSION)} FROM catalog_metadata_previous;
      DROP TABLE catalog_metadata_previous;
    `);
    database.pragma(`user_version = ${String(SCHEMA_VERSION)}`);
  });

  // 整表重建的升级（版本 7 的来源表）删旧表时外键检查要关着；关只能在事务外面做。
  // 升级完恢复原来的设置，verifySchema 再核对一遍外键都对得上。
  const foreignKeys = database.pragma("foreign_keys", { simple: true }) === 1;
  database.pragma("foreign_keys = OFF");
  try {
    migrate.immediate();
  } finally {
    database.pragma(`foreign_keys = ${foreignKeys ? "ON" : "OFF"}`);
  }
  verifySchema(database, siteId);
}
