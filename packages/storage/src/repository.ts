import type DatabaseConstructor from 'better-sqlite3';
import { parseProduct } from '@wiki-forge/catalog';
import type {
  Availability,
  BrandInfo,
  CategoryDefinition,
  NumericRange,
  ParameterValue,
  ProductFact,
  ProductInput,
  ProductRelations,
  SourceEvidence,
  StoredImage,
  StoredProduct,
  Unit,
  UnresolvedFact,
} from '@wiki-forge/catalog';
import { readAndInspectImages } from './images.js';

type Database = DatabaseConstructor.Database;

interface ProductRow {
  readonly slug: string;
  readonly brand: string;
  readonly model: string;
  readonly aliases_json: string;
  readonly official_url: string;
  readonly availability: Availability;
}

interface SourceRow {
  readonly id: number;
  readonly url: string;
  readonly title: string;
  readonly retrieved_at: string;
  readonly excerpt: string;
}

interface ProductSourceRow extends SourceRow {
  readonly role: 'market' | 'availability';
}

interface ParameterRow {
  readonly id: number;
  readonly key: string;
  readonly value_json: string;
  readonly unit: Unit;
}

interface CandidateRow {
  readonly id: number;
  readonly key: string;
  readonly value_json: string;
  readonly unit: Unit;
}

interface ImageRow {
  readonly bytes: Buffer;
  readonly mime_type: StoredImage['mimeType'];
  readonly sha256: string;
  readonly width: number;
  readonly height: number;
  readonly alt: string;
  readonly url: string;
  readonly title: string;
  readonly retrieved_at: string;
  readonly excerpt: string;
}

interface ProductMetadataRow {
  readonly product_slug: string;
  readonly key: 'brandInfo' | 'relations';
  readonly value_json: string;
}

interface ProductMetadata {
  brandInfo?: BrandInfo | null;
  relations?: ProductRelations | null;
}

function decodeJson(value: string): unknown {
  return JSON.parse(value) as unknown;
}

function toSourceEvidence(row: SourceRow): SourceEvidence {
  return {
    url: row.url,
    title: row.title,
    retrievedAt: row.retrieved_at,
    excerpt: row.excerpt,
  };
}

function insertSource(database: Database, evidence: SourceEvidence): number {
  const result = database
    .prepare('INSERT INTO sources (url, title, retrieved_at, excerpt) VALUES (?, ?, ?, ?)')
    .run(evidence.url, evidence.title, evidence.retrievedAt, evidence.excerpt);
  return Number(result.lastInsertRowid);
}

function insertFact(
  database: Database,
  productSlug: string,
  key: string,
  fact: ProductFact,
  category: CategoryDefinition,
): void {
  const value = fact.value;
  const definition = category.parameters.find((parameter) => parameter.key === key);
  let valueType: 'number' | 'text' | 'boolean' | 'enum' | 'multiselect';
  let numberValue: number | null = null;
  let rangeMin: number | null = null;
  let rangeMax: number | null = null;
  let textValue: string | null = null;
  let booleanValue: number | null = null;

  if (typeof value === 'number') {
    valueType = 'number';
    numberValue = value;
  } else if (typeof value === 'boolean') {
    valueType = 'boolean';
    booleanValue = Number(value);
  } else if (typeof value === 'string') {
    valueType = definition?.type === 'enum' ? 'enum' : 'text';
    textValue = value;
  } else if (Array.isArray(value)) {
    valueType = 'multiselect';
  } else {
    valueType = 'number';
    const range = value as NumericRange;
    rangeMin = range.min;
    rangeMax = range.max;
  }

  const result = database
    .prepare(
      `INSERT INTO parameters (
        product_slug, key, value_type, value_json, unit,
        number_value, range_min, range_max, text_value, boolean_value
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .run(
      productSlug,
      key,
      valueType,
      JSON.stringify(value),
      fact.unit,
      numberValue,
      rangeMin,
      rangeMax,
      textValue,
      booleanValue,
    );
  const parameterId = Number(result.lastInsertRowid);
  const insertEvidence = database.prepare(
    'INSERT INTO parameter_sources (parameter_id, ordinal, source_id) VALUES (?, ?, ?)',
  );

  fact.sources.forEach((source, ordinal) => {
    insertEvidence.run(parameterId, ordinal, insertSource(database, source));
  });
}

function insertCandidate(
  database: Database,
  productSlug: string,
  unresolvedFact: UnresolvedFact,
): void {
  const insertCandidateRow = database.prepare(
    `INSERT INTO unresolved_candidates
      (product_slug, key, ordinal, value_json, unit)
     VALUES (?, ?, ?, ?, ?)`,
  );
  const insertEvidence = database.prepare(
    'INSERT INTO candidate_sources (candidate_id, ordinal, source_id) VALUES (?, ?, ?)',
  );

  unresolvedFact.candidates.forEach((candidate, candidateOrdinal) => {
    const result = insertCandidateRow.run(
      productSlug,
      unresolvedFact.key,
      candidateOrdinal,
      JSON.stringify(candidate.value),
      candidate.unit,
    );
    const candidateId = Number(result.lastInsertRowid);
    candidate.sources.forEach((source, sourceOrdinal) => {
      insertEvidence.run(candidateId, sourceOrdinal, insertSource(database, source));
    });
  });
}

export class CatalogRepository {
  private readonly hasMetadata: boolean;

  constructor(private readonly database: Database) {
    const version = database.prepare('PRAGMA user_version').get() as
      { readonly user_version: number } | undefined;
    this.hasMetadata = version?.user_version === 2;
  }

  async saveProduct(
    input: ProductInput,
    category: CategoryDefinition,
    imageBaseDirectory: string,
  ): Promise<void> {
    const product = parseProduct(input, category);
    const images: StoredImage[] = await readAndInspectImages(product.images, imageBaseDirectory);

    const save = this.database.transaction(() => {
      this.database
        .prepare('INSERT INTO brands (name) VALUES (?) ON CONFLICT(name) DO NOTHING')
        .run(product.brand);
      const brand = this.database
        .prepare('SELECT id FROM brands WHERE name = ?')
        .get(product.brand) as { readonly id: number } | undefined;
      if (brand === undefined) throw new Error('Failed to resolve product brand');

      this.database
        .prepare(
          `INSERT INTO products (slug, brand_id, model, aliases_json, official_url, availability)
           VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT(slug) DO UPDATE SET
             brand_id = excluded.brand_id,
             model = excluded.model,
             aliases_json = excluded.aliases_json,
             official_url = excluded.official_url,
             availability = excluded.availability`,
        )
        .run(
          product.slug,
          brand.id,
          product.model,
          JSON.stringify(product.aliases),
          product.officialUrl,
          product.availability,
        );

      this.database.prepare('DELETE FROM product_sources WHERE product_slug = ?').run(product.slug);
      this.database.prepare('DELETE FROM parameters WHERE product_slug = ?').run(product.slug);
      this.database
        .prepare('DELETE FROM unresolved_candidates WHERE product_slug = ?')
        .run(product.slug);
      this.database.prepare('DELETE FROM product_images WHERE product_slug = ?').run(product.slug);

      const insertProductSource = this.database.prepare(
        'INSERT INTO product_sources (product_slug, role, source_id) VALUES (?, ?, ?)',
      );
      insertProductSource.run(
        product.slug,
        'market',
        insertSource(this.database, product.marketEvidence),
      );
      if (product.availabilitySource !== null) {
        insertProductSource.run(
          product.slug,
          'availability',
          insertSource(this.database, product.availabilitySource),
        );
      }

      for (const [key, fact] of Object.entries(product.facts)) {
        insertFact(this.database, product.slug, key, fact, category);
      }
      for (const fact of product.unresolvedFacts) {
        insertCandidate(this.database, product.slug, fact);
      }

      const insertImage = this.database.prepare(
        `INSERT INTO product_images (
          product_slug, ordinal, bytes, mime_type, sha256, width, height, alt, source_id
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      images.forEach((image, ordinal) => {
        insertImage.run(
          product.slug,
          ordinal,
          Buffer.from(image.bytes),
          image.mimeType,
          image.sha256,
          image.width,
          image.height,
          image.alt,
          insertSource(this.database, image.source),
        );
      });

      const metadataUpsert = this.database.prepare(
        `INSERT INTO product_metadata (product_slug, key, value_json) VALUES (?, ?, ?)
         ON CONFLICT(product_slug, key) DO UPDATE SET value_json = excluded.value_json`,
      );
      if (Object.hasOwn(product, 'brandInfo')) {
        metadataUpsert.run(product.slug, 'brandInfo', JSON.stringify(product.brandInfo));
      }
      if (Object.hasOwn(product, 'relations')) {
        metadataUpsert.run(product.slug, 'relations', JSON.stringify(product.relations));
      }

      this.database.exec(`
        DELETE FROM sources
        WHERE NOT EXISTS (SELECT 1 FROM product_sources WHERE source_id = sources.id)
          AND NOT EXISTS (SELECT 1 FROM parameter_sources WHERE source_id = sources.id)
          AND NOT EXISTS (SELECT 1 FROM candidate_sources WHERE source_id = sources.id)
          AND NOT EXISTS (SELECT 1 FROM product_images WHERE source_id = sources.id)
      `);
      this.database.exec(
        'DELETE FROM brands WHERE NOT EXISTS (SELECT 1 FROM products WHERE brand_id = brands.id)',
      );
    });

    save.immediate();
  }

  readProducts(): StoredProduct[] {
    const read = this.database.transaction(() => {
      const products = this.database
        .prepare(
          `SELECT p.slug, b.name AS brand, p.model, p.aliases_json, p.official_url, p.availability
           FROM products AS p
           JOIN brands AS b ON b.id = p.brand_id
           ORDER BY p.slug`,
        )
        .all() as ProductRow[];
      const productSources = this.database.prepare(
        `SELECT ps.role, s.id, s.url, s.title, s.retrieved_at, s.excerpt
         FROM product_sources AS ps
         JOIN sources AS s ON s.id = ps.source_id
         WHERE ps.product_slug = ?`,
      );
      const parameterRows = this.database.prepare(
        `SELECT id, key, value_json, unit FROM parameters
         WHERE product_slug = ? ORDER BY key`,
      );
      const parameterSources = this.database.prepare(
        `SELECT s.id, s.url, s.title, s.retrieved_at, s.excerpt
         FROM parameter_sources AS ps
         JOIN sources AS s ON s.id = ps.source_id
         WHERE ps.parameter_id = ? ORDER BY ps.ordinal`,
      );
      const candidateRows = this.database.prepare(
        `SELECT id, key, value_json, unit FROM unresolved_candidates
         WHERE product_slug = ? ORDER BY key, ordinal`,
      );
      const candidateSources = this.database.prepare(
        `SELECT s.id, s.url, s.title, s.retrieved_at, s.excerpt
         FROM candidate_sources AS cs
         JOIN sources AS s ON s.id = cs.source_id
         WHERE cs.candidate_id = ? ORDER BY cs.ordinal`,
      );
      const imageRows = this.database.prepare(
        `SELECT i.bytes, i.mime_type, i.sha256, i.width, i.height, i.alt,
                s.url, s.title, s.retrieved_at, s.excerpt
         FROM product_images AS i
         JOIN sources AS s ON s.id = i.source_id
         WHERE i.product_slug = ? ORDER BY i.ordinal`,
      );
      const productMetadata = new Map<string, ProductMetadata>();
      if (this.hasMetadata) {
        const metadataRows = this.database
          .prepare('SELECT product_slug, key, value_json FROM product_metadata')
          .all() as ProductMetadataRow[];
        for (const row of metadataRows) {
          const metadata = productMetadata.get(row.product_slug) ?? {};
          if (row.key === 'brandInfo') {
            metadata.brandInfo = decodeJson(row.value_json) as BrandInfo | null;
          } else {
            metadata.relations = decodeJson(row.value_json) as ProductRelations | null;
          }
          productMetadata.set(row.product_slug, metadata);
        }
      }

      return products.map((product): StoredProduct => {
        const linkedSources = productSources.all(product.slug) as ProductSourceRow[];
        const marketEvidenceRow = linkedSources.find((source) => source.role === 'market');
        const availabilityEvidenceRow = linkedSources.find(
          (source) => source.role === 'availability',
        );
        if (marketEvidenceRow === undefined) {
          throw new Error(`Product ${product.slug} is missing market evidence`);
        }

        const facts: Record<string, ProductFact> = {};
        const rows = parameterRows.all(product.slug) as ParameterRow[];
        for (const row of rows) {
          const sources = parameterSources.all(row.id) as SourceRow[];
          facts[row.key] = {
            value: decodeJson(row.value_json) as ParameterValue,
            unit: row.unit,
            sources: sources.map(toSourceEvidence),
          };
        }

        const unresolvedFacts = new Map<string, ProductFact[]>();
        const candidates = candidateRows.all(product.slug) as CandidateRow[];
        for (const candidate of candidates) {
          const sources = (candidateSources.all(candidate.id) as SourceRow[]).map(toSourceEvidence);
          const values = unresolvedFacts.get(candidate.key) ?? [];
          values.push({
            value: decodeJson(candidate.value_json) as ParameterValue,
            unit: candidate.unit,
            sources,
          });
          unresolvedFacts.set(candidate.key, values);
        }

        const images = (imageRows.all(product.slug) as ImageRow[]).map((image): StoredImage => ({
          bytes: Uint8Array.from(image.bytes),
          mimeType: image.mime_type,
          sha256: image.sha256,
          width: image.width,
          height: image.height,
          alt: image.alt,
          source: {
            url: image.url,
            title: image.title,
            retrievedAt: image.retrieved_at,
            excerpt: image.excerpt,
          },
        }));

        return {
          slug: product.slug,
          brand: product.brand,
          model: product.model,
          aliases: decodeJson(product.aliases_json) as readonly string[],
          officialUrl: product.official_url,
          marketEvidence: toSourceEvidence(marketEvidenceRow),
          availability: product.availability,
          availabilitySource:
            availabilityEvidenceRow === undefined
              ? null
              : toSourceEvidence(availabilityEvidenceRow),
          facts,
          unresolvedFacts: [...unresolvedFacts].map(([key, values]) => ({
            key,
            candidates: values,
          })),
          ...(productMetadata.get(product.slug) ?? {}),
          images,
        };
      });
    });

    return read();
  }
}
