import type DatabaseConstructor from "better-sqlite3";
import type {
  Availability,
  BrandRecord,
  NumericRange,
  ParameterDefinition,
  ParameterValue,
  ProductFact,
  ProductInput,
  ProductRelations,
  SourceEvidence,
  SourceKind,
  StoredBrandImage,
  StoredImage,
  StoredProduct,
  Unit,
  UnresolvedFact,
} from "@wiki-forge/catalog";

type Database = DatabaseConstructor.Database;

// 主库的读写。一款产品整份保存在一个事务里：先删掉这款的旧参数、来源、图片，再整份写入，
// 所以同一款重复入库就是整体更新。品牌资料单独保存，品牌可以先于它的产品入库。

/** 给一款产品补参数的结果：补上了哪些、覆盖了哪些、因为已经有（或正说法不一）没动哪些。 */
export interface FactsAddResult {
  readonly slug: string;
  readonly added: readonly string[];
  readonly replaced: readonly string[];
  readonly kept: readonly string[];
  /** 这款补不了的原因，例如主库里没有这款；有这一项时前三项为空。 */
  readonly error?: string;
}

interface ProductRow {
  readonly slug: string;
  readonly brand: string;
  readonly model: string;
  readonly aliases_json: string;
  readonly official_url: string;
  readonly availability: Availability;
}

interface SourceRow {
  readonly url: string;
  readonly title: string;
  readonly retrieved_at: string;
  readonly excerpt: string;
  readonly kind: SourceKind;
}

interface ProductSourceRow extends SourceRow {
  readonly role: "market" | "availability";
}

interface ParameterRow {
  readonly id: number;
  readonly key: string;
  readonly value_json: string;
  readonly unit: Unit;
}

interface ImageRow extends SourceRow {
  readonly bytes: Buffer;
  readonly mime_type: StoredImage["mimeType"];
  readonly sha256: string;
  readonly width: number;
  readonly height: number;
  readonly alt: string;
}

interface BrandRow {
  readonly name: string;
  readonly website: string | null;
  readonly country: string | null;
  readonly url: string | null;
  readonly title: string | null;
  readonly retrieved_at: string | null;
  readonly excerpt: string | null;
  readonly kind: SourceKind | null;
  readonly product_count: number;
  readonly id: number;
}

interface BrandImageRow extends SourceRow {
  readonly role: "logo" | "icon";
  readonly bytes: Buffer;
  readonly mime_type: StoredBrandImage["mimeType"];
  readonly sha256: string;
  readonly width: number;
  readonly height: number;
}

/** 一个品牌这次要写入的标志图；没给的那种保持原样。 */
export interface BrandImages {
  readonly logo?: StoredBrandImage;
  readonly icon?: StoredBrandImage;
}

/** 主库里的品牌：只从产品里带出来的品牌还没有官网、国家和来源。 */
export interface StoredBrand {
  readonly name: string;
  readonly website: string | null;
  readonly country: string | null;
  readonly source: SourceEvidence | null;
  readonly productCount: number;
  readonly logo: StoredBrandImage | null;
  readonly icon: StoredBrandImage | null;
}

const SOURCE_COLUMNS = "s.url, s.title, s.retrieved_at, s.excerpt, s.kind";

function decodeJson(value: string): unknown {
  return JSON.parse(value) as unknown;
}

function toSourceEvidence(row: SourceRow): SourceEvidence {
  return { url: row.url, title: row.title, retrievedAt: row.retrieved_at, excerpt: row.excerpt, kind: row.kind };
}

function insertSource(database: Database, evidence: SourceEvidence): number {
  const result = database
    .prepare("INSERT INTO sources (url, title, retrieved_at, excerpt, kind) VALUES (?, ?, ?, ?, ?)")
    .run(evidence.url, evidence.title, evidence.retrievedAt, evidence.excerpt, evidence.kind);
  return Number(result.lastInsertRowid);
}

function insertFact(
  database: Database,
  productSlug: string,
  key: string,
  fact: ProductFact,
  definition: ParameterDefinition | undefined,
): void {
  const value = fact.value;
  let valueType: "number" | "text" | "boolean" | "enum" | "multiselect";
  let numberValue: number | null = null;
  let rangeMin: number | null = null;
  let rangeMax: number | null = null;
  let textValue: string | null = null;
  let booleanValue: number | null = null;

  if (typeof value === "number") {
    valueType = "number";
    numberValue = value;
  } else if (typeof value === "boolean") {
    valueType = "boolean";
    booleanValue = Number(value);
  } else if (typeof value === "string") {
    valueType = definition?.type === "enum" ? "enum" : "text";
    textValue = value;
  } else if (Array.isArray(value)) {
    valueType = "multiselect";
  } else {
    valueType = "number";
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
    "INSERT INTO parameter_sources (parameter_id, ordinal, source_id) VALUES (?, ?, ?)",
  );
  fact.sources.forEach((source, ordinal) => {
    insertEvidence.run(parameterId, ordinal, insertSource(database, source));
  });
}

function insertCandidates(database: Database, productSlug: string, unresolvedFact: UnresolvedFact): void {
  const insertCandidateRow = database.prepare(
    "INSERT INTO unresolved_candidates (product_slug, key, ordinal, value_json, unit) VALUES (?, ?, ?, ?, ?)",
  );
  const insertEvidence = database.prepare(
    "INSERT INTO candidate_sources (candidate_id, ordinal, source_id) VALUES (?, ?, ?)",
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

/** 按名字找品牌，只差大小写的算同一个（例如 HARIO 和 Hario），沿用主库里原来的写法。 */
function findBrand(database: Database, name: string): number | undefined {
  const brand = database
    .prepare("SELECT id FROM brands WHERE name = ? COLLATE NOCASE ORDER BY id LIMIT 1")
    .get(name) as { readonly id: number } | undefined;
  return brand?.id;
}

function ensureBrand(database: Database, name: string): number {
  const existing = findBrand(database, name);
  if (existing !== undefined) return existing;
  database.prepare("INSERT INTO brands (name) VALUES (?)").run(name);
  const created = findBrand(database, name);
  if (created === undefined) throw new Error(`Failed to resolve brand ${name}`);
  return created;
}

/** 一款产品挂着的全部资料：来源、参数、说法不一的候选、图片、关系。 */
const PRODUCT_DETAIL_TABLES = [
  "product_sources",
  "parameters",
  "unresolved_candidates",
  "product_images",
  "product_metadata",
] as const;

function deleteProductDetails(database: Database, slug: string): void {
  for (const table of PRODUCT_DETAIL_TABLES) {
    database.prepare(`DELETE FROM ${table} WHERE product_slug = ?`).run(slug);
  }
}

/** 删掉只因产品入库顺手建出来、现在已经没有产品也没有品牌资料的品牌。 */
function deleteOrphanBrands(database: Database): void {
  database.exec(`
    DELETE FROM brands
    WHERE source_id IS NULL
      AND NOT EXISTS (SELECT 1 FROM products WHERE brand_id = brands.id)
      AND NOT EXISTS (SELECT 1 FROM brand_images WHERE brand_id = brands.id)
  `);
}

/** 删掉没有任何地方再引用的来源（整份更新后旧来源就没人用了）。 */
function deleteOrphanSources(database: Database): void {
  database.exec(`
    DELETE FROM sources
    WHERE NOT EXISTS (SELECT 1 FROM product_sources WHERE source_id = sources.id)
      AND NOT EXISTS (SELECT 1 FROM parameter_sources WHERE source_id = sources.id)
      AND NOT EXISTS (SELECT 1 FROM candidate_sources WHERE source_id = sources.id)
      AND NOT EXISTS (SELECT 1 FROM product_images WHERE source_id = sources.id)
      AND NOT EXISTS (SELECT 1 FROM brands WHERE source_id = sources.id)
      AND NOT EXISTS (SELECT 1 FROM brand_images WHERE source_id = sources.id)
  `);
}

/** 按角色替换一个品牌的标志图。 */
function writeBrandImages(database: Database, brandId: number, images: BrandImages): void {
  const remove = database.prepare("DELETE FROM brand_images WHERE brand_id = ? AND role = ?");
  const insert = database.prepare(
    `INSERT INTO brand_images (brand_id, role, bytes, mime_type, sha256, width, height, source_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  for (const role of ["logo", "icon"] as const) {
    const image = images[role];
    if (image === undefined) continue;
    remove.run(brandId, role);
    insert.run(
      brandId,
      role,
      Buffer.from(image.bytes),
      image.mimeType,
      image.sha256,
      image.width,
      image.height,
      insertSource(database, image.source),
    );
  }
}

export class CatalogRepository {
  constructor(private readonly database: Database) {}

  /**
   * 给已入库的产品补参数，不动它的图片、来源和别的参数。已经有这个参数（或者它正处在「说法不一」里）时
   * 默认不动，replace 为真才覆盖；覆盖说法不一的参数时，旧的候选值一并删掉。一款产品一个事务。
   */
  addFacts(
    slug: string,
    facts: Readonly<Record<string, ProductFact>>,
    definitions: ReadonlyMap<string, ParameterDefinition>,
    replace: boolean,
  ): FactsAddResult {
    const run = this.database.transaction((): FactsAddResult => {
      const exists = this.database.prepare("SELECT 1 FROM products WHERE slug = ?").get(slug);
      if (exists === undefined) throw new Error(`主库里没有 ${slug}`);
      const added: string[] = [];
      const replaced: string[] = [];
      const kept: string[] = [];
      for (const [key, fact] of Object.entries(facts)) {
        const has = this.database.prepare("SELECT 1 FROM parameters WHERE product_slug = ? AND key = ?").get(slug, key);
        const disputed = this.database
          .prepare("SELECT 1 FROM unresolved_candidates WHERE product_slug = ? AND key = ? LIMIT 1")
          .get(slug, key);
        const present = has !== undefined || disputed !== undefined;
        if (present && !replace) {
          kept.push(key);
          continue;
        }
        this.database.prepare("DELETE FROM parameters WHERE product_slug = ? AND key = ?").run(slug, key);
        this.database.prepare("DELETE FROM unresolved_candidates WHERE product_slug = ? AND key = ?").run(slug, key);
        insertFact(this.database, slug, key, fact, definitions.get(key));
        (present ? replaced : added).push(key);
      }
      deleteOrphanSources(this.database);
      return { slug, added, replaced, kept };
    });
    return run();
  }

  /** 保存一款已检查过的产品；images 是已读好、验过的图片，顺序即展示顺序。 */
  saveProduct(
    product: ProductInput,
    images: readonly StoredImage[],
    definitions: ReadonlyMap<string, ParameterDefinition>,
  ): void {
    const save = this.database.transaction(() => {
      const brandId = ensureBrand(this.database, product.brand);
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
          brandId,
          product.model,
          JSON.stringify(product.aliases),
          product.officialUrl,
          product.availability,
        );

      deleteProductDetails(this.database, product.slug);

      const insertProductSource = this.database.prepare(
        "INSERT INTO product_sources (product_slug, role, source_id) VALUES (?, ?, ?)",
      );
      if (product.marketEvidence !== null) {
        insertProductSource.run(product.slug, "market", insertSource(this.database, product.marketEvidence));
      }
      if (product.availabilitySource !== null) {
        insertProductSource.run(product.slug, "availability", insertSource(this.database, product.availabilitySource));
      }

      for (const [key, fact] of Object.entries(product.facts)) {
        insertFact(this.database, product.slug, key, fact, definitions.get(key));
      }
      for (const fact of product.unresolvedFacts) {
        insertCandidates(this.database, product.slug, fact);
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

      if (product.relations !== null) {
        this.database
          .prepare("INSERT INTO product_metadata (product_slug, key, value_json) VALUES (?, 'relations', ?)")
          .run(product.slug, JSON.stringify(product.relations));
      }

      deleteOrphanBrands(this.database);
      deleteOrphanSources(this.database);
    });

    save.immediate();
  }

  /** 删掉一款产品和它的全部资料，顺带清掉没人用的来源和空品牌；主库里没有这款时返回 false。 */
  deleteProduct(slug: string): boolean {
    const remove = this.database.transaction(() => {
      deleteProductDetails(this.database, slug);
      const removed = this.database.prepare("DELETE FROM products WHERE slug = ?").run(slug).changes > 0;
      deleteOrphanBrands(this.database);
      deleteOrphanSources(this.database);
      return removed;
    });
    return remove.immediate();
  }

  /** 保存品牌清单里的官网、国家和来源；同名品牌整体更新。 */
  saveBrands(brands: readonly BrandRecord[], images: ReadonlyMap<string, BrandImages> = new Map()): void {
    const save = this.database.transaction(() => {
      const update = this.database.prepare("UPDATE brands SET website = ?, country = ?, source_id = ? WHERE id = ?");
      for (const brand of brands) {
        const brandId = ensureBrand(this.database, brand.name);
        update.run(brand.website, brand.country, insertSource(this.database, brand.source), brandId);
        writeBrandImages(this.database, brandId, images.get(brand.name) ?? {});
      }
      deleteOrphanSources(this.database);
    });
    save.immediate();
  }

  /** 给已有品牌补标志图；主库里没有的品牌报错，要先入库品牌清单。 */
  saveBrandImages(images: ReadonlyMap<string, BrandImages>): void {
    const save = this.database.transaction(() => {
      for (const [name, brandImages] of images) {
        const brandId = findBrand(this.database, name);
        if (brandId === undefined) throw new Error(`主库里没有品牌「${name}」，先入库它的品牌清单`);
        writeBrandImages(this.database, brandId, brandImages);
      }
      deleteOrphanSources(this.database);
    });
    save.immediate();
  }

  readBrands(): StoredBrand[] {
    const rows = this.database
      .prepare(
        `SELECT b.id, b.name, b.website, b.country, ${SOURCE_COLUMNS},
                (SELECT COUNT(*) FROM products AS p WHERE p.brand_id = b.id) AS product_count
         FROM brands AS b
         LEFT JOIN sources AS s ON s.id = b.source_id
         ORDER BY b.name`,
      )
      .all() as BrandRow[];
    const imageRows = this.database.prepare(
      `SELECT bi.role, bi.bytes, bi.mime_type, bi.sha256, bi.width, bi.height, ${SOURCE_COLUMNS}
       FROM brand_images AS bi JOIN sources AS s ON s.id = bi.source_id
       WHERE bi.brand_id = ?`,
    );
    const imagesOf = (brandId: number): { logo: StoredBrandImage | null; icon: StoredBrandImage | null } => {
      const found: { logo: StoredBrandImage | null; icon: StoredBrandImage | null } = { logo: null, icon: null };
      for (const row of imageRows.all(brandId) as BrandImageRow[]) {
        found[row.role] = {
          bytes: Uint8Array.from(row.bytes),
          mimeType: row.mime_type,
          sha256: row.sha256,
          width: row.width,
          height: row.height,
          source: toSourceEvidence(row),
        };
      }
      return found;
    };
    return rows.map((row) => ({
      name: row.name,
      website: row.website,
      country: row.country,
      source:
        row.url === null || row.title === null || row.retrieved_at === null || row.excerpt === null || row.kind === null
          ? null
          : { url: row.url, title: row.title, retrievedAt: row.retrieved_at, excerpt: row.excerpt, kind: row.kind },
      productCount: row.product_count,
      ...imagesOf(row.id),
    }));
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
        `SELECT ps.role, ${SOURCE_COLUMNS}
         FROM product_sources AS ps JOIN sources AS s ON s.id = ps.source_id
         WHERE ps.product_slug = ?`,
      );
      const parameterRows = this.database.prepare(
        "SELECT id, key, value_json, unit FROM parameters WHERE product_slug = ? ORDER BY key",
      );
      const parameterSources = this.database.prepare(
        `SELECT ${SOURCE_COLUMNS}
         FROM parameter_sources AS ps JOIN sources AS s ON s.id = ps.source_id
         WHERE ps.parameter_id = ? ORDER BY ps.ordinal`,
      );
      const candidateRows = this.database.prepare(
        "SELECT id, key, value_json, unit FROM unresolved_candidates WHERE product_slug = ? ORDER BY key, ordinal",
      );
      const candidateSources = this.database.prepare(
        `SELECT ${SOURCE_COLUMNS}
         FROM candidate_sources AS cs JOIN sources AS s ON s.id = cs.source_id
         WHERE cs.candidate_id = ? ORDER BY cs.ordinal`,
      );
      const imageRows = this.database.prepare(
        `SELECT i.bytes, i.mime_type, i.sha256, i.width, i.height, i.alt, ${SOURCE_COLUMNS}
         FROM product_images AS i JOIN sources AS s ON s.id = i.source_id
         WHERE i.product_slug = ? ORDER BY i.ordinal`,
      );
      const relationRows = this.database
        .prepare("SELECT product_slug, value_json FROM product_metadata WHERE key = 'relations'")
        .all() as { readonly product_slug: string; readonly value_json: string }[];
      const relations = new Map(
        relationRows.map((row) => [row.product_slug, decodeJson(row.value_json) as ProductRelations | null]),
      );

      return products.map((product): StoredProduct => {
        const linkedSources = productSources.all(product.slug) as ProductSourceRow[];
        const marketEvidence = linkedSources.find((source) => source.role === "market");
        const availabilityEvidence = linkedSources.find((source) => source.role === "availability");
        // 不要求市场证明的站（功能 1.6）没有这一条；要求的站入库时已查过，上网站前的检查还会再拦一次。

        const facts: Record<string, ProductFact> = {};
        for (const row of parameterRows.all(product.slug) as ParameterRow[]) {
          facts[row.key] = {
            value: decodeJson(row.value_json) as ParameterValue,
            unit: row.unit,
            sources: (parameterSources.all(row.id) as SourceRow[]).map(toSourceEvidence),
          };
        }

        const unresolved = new Map<string, ProductFact[]>();
        for (const candidate of candidateRows.all(product.slug) as ParameterRow[]) {
          const values = unresolved.get(candidate.key) ?? [];
          values.push({
            value: decodeJson(candidate.value_json) as ParameterValue,
            unit: candidate.unit,
            sources: (candidateSources.all(candidate.id) as SourceRow[]).map(toSourceEvidence),
          });
          unresolved.set(candidate.key, values);
        }

        const images = (imageRows.all(product.slug) as ImageRow[]).map((image): StoredImage => ({
          bytes: Uint8Array.from(image.bytes),
          mimeType: image.mime_type,
          sha256: image.sha256,
          width: image.width,
          height: image.height,
          alt: image.alt,
          source: toSourceEvidence(image),
        }));

        return {
          slug: product.slug,
          brand: product.brand,
          model: product.model,
          aliases: decodeJson(product.aliases_json) as readonly string[],
          officialUrl: product.official_url,
          marketEvidence: marketEvidence === undefined ? null : toSourceEvidence(marketEvidence),
          availability: product.availability,
          availabilitySource: availabilityEvidence === undefined ? null : toSourceEvidence(availabilityEvidence),
          facts,
          unresolvedFacts: [...unresolved].map(([key, candidates]) => ({ key, candidates })),
          images,
          relations: relations.get(product.slug) ?? null,
        };
      });
    });

    return read();
  }
}
