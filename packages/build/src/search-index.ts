import type Database from 'better-sqlite3';
import * as catalog from '@wiki-forge/catalog';
import type { CategoryDefinition, PublicProduct, StoredProduct } from '@wiki-forge/catalog';

type SqliteDatabase = InstanceType<typeof Database>;
const catalogNormalizer: unknown = Reflect.get(catalog, 'normalizeSearchName');

interface PreparedSearchProduct {
  readonly source: StoredProduct;
  readonly document: PublicProduct;
}

function normalizeProductName(name: string): string {
  if (typeof catalogNormalizer !== 'function') {
    throw new Error('Catalog does not export normalizeSearchName');
  }
  const normalized: unknown = Reflect.apply(catalogNormalizer, catalog, [name]);
  if (typeof normalized !== 'string') {
    throw new Error('Catalog normalizeSearchName returned an invalid value');
  }
  return normalized;
}

export function createSearchIndexTables(database: SqliteDatabase): void {
  database.exec(`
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
}

export function insertSearchIndexes(
  database: SqliteDatabase,
  products: readonly PreparedSearchProduct[],
  category: CategoryDefinition,
): void {
  const insertName = database.prepare(`
    INSERT INTO product_names (product_slug, name, normalized)
    VALUES (@productSlug, @name, @normalized)
  `);
  const insertOption = database.prepare(`
    INSERT INTO parameter_options (product_slug, key, value)
    VALUES (@productSlug, @key, @value)
  `);
  const definitions = new Map(category.parameters.map((parameter) => [parameter.key, parameter]));

  database
    .transaction(() => {
      for (const { source, document } of products) {
        const names = [
          document.model,
          `${document.brand} ${document.model}`,
          ...document.aliases,
          document.brand,
        ];
        const seenNames = new Set<string>();
        for (const name of names) {
          if (name.trim().length === 0) continue;
          const normalized = normalizeProductName(name);
          if (normalized.length === 0 || seenNames.has(normalized)) continue;
          seenNames.add(normalized);
          insertName.run({ productSlug: document.slug, name, normalized });
        }

        for (const [key, fact] of Object.entries(source.facts)) {
          const definition = definitions.get(key);
          if (definition === undefined) continue;

          let values: readonly string[] = [];
          if (definition.type === 'boolean' && typeof fact.value === 'boolean') {
            values = [fact.value ? 'true' : 'false'];
          } else if (definition.type === 'enum' && typeof fact.value === 'string') {
            values = [fact.value];
          } else if (definition.type === 'multiselect' && Array.isArray(fact.value)) {
            values = fact.value.filter((value): value is string => typeof value === 'string');
          }

          for (const value of new Set(values)) {
            insertOption.run({ productSlug: document.slug, key, value });
          }
        }
      }
    })
    .immediate();
}
