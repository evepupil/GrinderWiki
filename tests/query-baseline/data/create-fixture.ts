import Database from 'better-sqlite3';
import { existsSync, mkdirSync, statSync } from 'node:fs';
import { dirname } from 'node:path';
import type { FixtureInfo, FixtureOptions } from '../contracts.js';

const SCHEMA_VERSION = 1;
const FIXTURE_MARKER = 'wiki-forge-query-baseline-synthetic-fixture';

export interface FixtureProduct {
  readonly id: number;
  readonly brand: string;
  readonly model: string;
  readonly aliases: string;
  readonly grinder_type: string;
  readonly burr_type: string;
  readonly burr_mm: number;
  readonly weight_g: number;
  readonly hopper_g: number;
  readonly released_year: number;
  readonly in_production: number;
  readonly stepless: number;
  readonly rpm: number;
  readonly height_mm: number;
  readonly width_mm: number;
  readonly depth_mm: number;
  readonly source_url: string;
  readonly checked_at: string;
  readonly description: string;
}

function padId(id: number): string {
  return String(id).padStart(6, '0');
}

export function generateFixtureProduct(id: number): FixtureProduct {
  if (!Number.isSafeInteger(id) || id < 1) {
    throw new RangeError('Fixture product id must be a positive safe integer');
  }

  const burrSizes = [38, 40, 48, 54, 64, 83] as const;
  const grinderTypes = ['hand', 'electric'] as const;
  const burrTypes = ['conical', 'flat'] as const;
  const burrMm = burrSizes[(id - 1) % burrSizes.length] ?? 38;
  const grinderType = grinderTypes[(id - 1) % grinderTypes.length] ?? 'hand';
  const burrType = burrTypes[Math.floor((id - 1) / 2) % burrTypes.length] ?? 'conical';
  const weight = 350 + ((id * 37) % 1650);
  const hopper = 20 + ((id * 13) % 501);
  const production = id % 5 === 0 ? 0 : 1;
  const description = [
    `Synthetic coffee grinder catalog record ${padId(id)}.`,
    `Fixture Brand ${String((id - 1) % 48).padStart(2, '0')} ${padId(id)} uses ${String(burrMm)} mm ${burrType} burrs.`,
    `Deterministic reference specifications: ${grinderType} grinder, ${String(weight)} g product weight, ${String(hopper)} g hopper, ${production ? 'currently in production' : 'discontinued'}, with measured dimensions and motor speed recorded for local query benchmarking.`,
    'This synthetic description is intentionally substantive and contains no real manufacturer claims.',
  ].join(' ');

  return {
    id,
    brand: `Fixture Brand ${String((id - 1) % 48).padStart(2, '0')}`,
    model: `Fixture Model ${padId(id)}`,
    aliases: `fixturealias${padId(id)} coffee grinder model ${padId(id)}`,
    grinder_type: grinderType,
    burr_type: burrType,
    burr_mm: burrMm,
    weight_g: weight,
    hopper_g: hopper,
    released_year: 2000 + ((id * 7) % 25),
    in_production: production,
    stepless: id % 2,
    rpm: 300 + ((id * 17) % 1201),
    height_mm: 120 + ((id * 11) % 301),
    width_mm: 90 + ((id * 7) % 181),
    depth_mm: 100 + ((id * 19) % 221),
    source_url: `https://example.invalid/fixture/products/${String(id)}`,
    checked_at: '2025-01-01T00:00:00.000Z',
    description,
  };
}

function readRecognizedFixture(databasePath: string, expectedRowCount: number): FixtureInfo {
  const database = new Database(databasePath, { readonly: true, fileMustExist: true });
  try {
    const metadataExists = database
      .prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'fixture_metadata'")
      .get();
    if (!metadataExists)
      throw new Error(`Refusing to replace unrecognized database: ${databasePath}`);

    const metadata = database.prepare('SELECT key, value FROM fixture_metadata').all() as {
      key: string;
      value: string;
    }[];
    const values = new Map(metadata.map(({ key, value }) => [key, value]));
    if (
      values.get('fixture_marker') !== FIXTURE_MARKER ||
      values.get('schema_version') !== String(SCHEMA_VERSION)
    ) {
      throw new Error(`Existing database is not a compatible query fixture: ${databasePath}`);
    }

    const productCount = (
      database.prepare('SELECT COUNT(*) AS count FROM products').get() as {
        count: number;
      }
    ).count;
    const ftsCount = (
      database.prepare('SELECT COUNT(*) AS count FROM products_fts').get() as {
        count: number;
      }
    ).count;
    if (
      values.get('row_count') !== String(expectedRowCount) ||
      productCount !== expectedRowCount ||
      ftsCount !== expectedRowCount
    ) {
      throw new Error(`Existing query fixture has an unexpected row count: ${databasePath}`);
    }
  } catch (error) {
    if (error instanceof Error && error.message.includes(databasePath)) throw error;
    throw new Error(`Refusing to replace unrecognized database: ${databasePath}`, { cause: error });
  } finally {
    database.close();
  }

  return {
    path: databasePath,
    rowCount: expectedRowCount,
    sizeBytes: statSync(databasePath).size,
    schemaVersion: SCHEMA_VERSION,
  };
}

export function createFixture(databasePath: string, options: FixtureOptions = {}): FixtureInfo {
  const rowCount = options.rowCount ?? 120_000;
  if (!Number.isSafeInteger(rowCount) || rowCount < 0) {
    throw new RangeError('Fixture rowCount must be a non-negative safe integer');
  }

  if (existsSync(databasePath)) return readRecognizedFixture(databasePath, rowCount);

  mkdirSync(dirname(databasePath), { recursive: true });
  const database = new Database(databasePath);
  try {
    database.pragma('journal_mode = DELETE');
    database.pragma('synchronous = NORMAL');
    database.exec(`
      CREATE TABLE fixture_metadata (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
      INSERT INTO fixture_metadata (key, value) VALUES
        ('fixture_marker', '${FIXTURE_MARKER}'),
        ('schema_version', '${String(SCHEMA_VERSION)}'),
        ('row_count', '${String(rowCount)}');

      CREATE TABLE products (
        id INTEGER PRIMARY KEY,
        brand TEXT NOT NULL,
        model TEXT NOT NULL,
        aliases TEXT NOT NULL,
        grinder_type TEXT NOT NULL,
        burr_type TEXT NOT NULL,
        burr_mm INTEGER NOT NULL,
        weight_g INTEGER NOT NULL,
        hopper_g INTEGER NOT NULL,
        released_year INTEGER NOT NULL,
        in_production INTEGER NOT NULL,
        stepless INTEGER NOT NULL,
        rpm INTEGER NOT NULL,
        height_mm INTEGER NOT NULL,
        width_mm INTEGER NOT NULL,
        depth_mm INTEGER NOT NULL,
        source_url TEXT NOT NULL,
        checked_at TEXT NOT NULL,
        description TEXT NOT NULL
      );
      CREATE INDEX idx_products_brand_weight_production
        ON products (brand, weight_g, in_production, id);
      CREATE INDEX idx_products_weight_id ON products (weight_g, id);
      CREATE INDEX idx_products_production_brand ON products (in_production, brand);
      CREATE VIRTUAL TABLE products_fts USING fts5(model, aliases, description);
    `);

    const insertProduct = database.prepare(`
      INSERT INTO products (
        id, brand, model, aliases, grinder_type, burr_type, burr_mm, weight_g,
        hopper_g, released_year, in_production, stepless, rpm, height_mm,
        width_mm, depth_mm, source_url, checked_at, description
      ) VALUES (
        @id, @brand, @model, @aliases, @grinder_type, @burr_type, @burr_mm, @weight_g,
        @hopper_g, @released_year, @in_production, @stepless, @rpm, @height_mm,
        @width_mm, @depth_mm, @source_url, @checked_at, @description
      )
    `);
    const insertFts = database.prepare(
      'INSERT INTO products_fts (rowid, model, aliases, description) VALUES (?, ?, ?, ?)',
    );
    const insertRows = database.transaction(() => {
      for (let id = 1; id <= rowCount; id += 1) {
        const product = generateFixtureProduct(id);
        insertProduct.run(product);
        insertFts.run(id, product.model, product.aliases, product.description);
      }
    });
    insertRows();
    database.prepare("INSERT INTO products_fts (products_fts) VALUES ('optimize')").run();
    database.pragma('optimize');
    database.exec('VACUUM');
  } finally {
    database.close();
  }

  return {
    path: databasePath,
    rowCount,
    sizeBytes: statSync(databasePath).size,
    schemaVersion: SCHEMA_VERSION,
  };
}
