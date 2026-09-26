import Database from 'better-sqlite3';
import { PNG_BYTES, source } from '../m1/helpers.js';

export const SCHEMA_V1_APPLICATION_ID = 1_464_225_073;

const SCHEMA_V1_SQL = `
  CREATE TABLE catalog_metadata (
    singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
    site_id TEXT NOT NULL,
    schema_version INTEGER NOT NULL CHECK (schema_version = 1)
  );
  CREATE TABLE brands (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE);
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

export function createSchemaV1Fixture(databasePath: string, siteId: string): void {
  const database = new Database(databasePath);
  try {
    database.pragma('foreign_keys = ON');
    database.exec(SCHEMA_V1_SQL);
    database.pragma(`application_id = ${String(SCHEMA_V1_APPLICATION_ID)}`);
    database.pragma('user_version = 1');
    database
      .prepare('INSERT INTO catalog_metadata (singleton, site_id, schema_version) VALUES (1, ?, 1)')
      .run(siteId);
    database.prepare('INSERT INTO brands (id, name) VALUES (1, ?)').run('Legacy Maker');
    const evidence = [
      source('https://legacy.example/market'),
      source('https://legacy.example/availability'),
      source('https://legacy.example/weight'),
      source('https://legacy.example/image'),
    ];
    const addSource = database.prepare(
      'INSERT INTO sources (url, title, retrieved_at, excerpt) VALUES (?, ?, ?, ?)',
    );
    evidence.forEach((item, index) => {
      addSource.run(item.url, item.title, item.retrievedAt, item.excerpt);
      if (index === 0) {
        database
          .prepare(
            `INSERT INTO products
           (slug, brand_id, model, aliases_json, official_url, availability)
           VALUES ('legacy-grinder', 1, 'Legacy Grinder', '["Legacy"]',
             'https://legacy.example/product', 'available')`,
          )
          .run();
      }
    });
    database
      .prepare('INSERT INTO product_sources (product_slug, role, source_id) VALUES (?, ?, ?)')
      .run('legacy-grinder', 'market', 1);
    database
      .prepare('INSERT INTO product_sources (product_slug, role, source_id) VALUES (?, ?, ?)')
      .run('legacy-grinder', 'availability', 2);
    database
      .prepare(
        `INSERT INTO parameters
        (id, product_slug, key, value_type, value_json, unit, number_value)
        VALUES (1, 'legacy-grinder', 'weight', 'number', '750', 'g', 750)`,
      )
      .run();
    database
      .prepare('INSERT INTO parameter_sources (parameter_id, ordinal, source_id) VALUES (1, 0, 3)')
      .run();
    database
      .prepare(
        `INSERT INTO product_images
        (product_slug, ordinal, bytes, mime_type, sha256, width, height, alt, source_id)
        VALUES ('legacy-grinder', 0, ?, 'image/png', 'legacy-image-hash', 1, 1,
          'Legacy grinder photo', 4)`,
      )
      .run(PNG_BYTES);
  } finally {
    database.close();
  }
}
