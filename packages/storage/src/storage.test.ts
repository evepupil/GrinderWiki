import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Database from "better-sqlite3";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { parseFactsPatch, parseProduct } from "@wiki-forge/catalog";
import { productFile, source, testCategory } from "../../catalog/src/test-fixtures.js";
import { inspectLogoShape, openCatalog, readAndInspectBrandImage, SCHEMA_VERSION } from "./index.js";
import { APPLICATION_ID, convertBrandCountries } from "./migrations.js";

let directory: string;

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), "wiki-storage-"));
});

afterEach(() => {
  rmSync(directory, { recursive: true, force: true });
});

/** 资料样例里引用的 images/1.png。 */
async function writeImage(): Promise<void> {
  mkdirSync(join(directory, "images"), { recursive: true });
  await sharp({ create: { width: 4, height: 4, channels: 3, background: "#ffffff" } })
    .png()
    .toFile(join(directory, "images", "1.png"));
}

describe("catalog store", () => {
  it("saves a product with sources, kinds and images, and reads it back", async () => {
    await writeImage();
    const store = openCatalog(join(directory, "catalog.sqlite"), "grinders");
    try {
      await store.saveProduct(parseProduct(productFile(), testCategory), testCategory, directory);
      const [product] = store.readProducts();
      expect(product?.facts["weight"]).toMatchObject({ value: 589.7, unit: "g" });
      expect(product?.facts["capacity"]?.sources[0]?.kind).toBe("retailer");
      expect(product?.images).toHaveLength(1);
      expect(product?.images[0]?.mimeType).toBe("image/png");
      expect(product?.relations).toBeNull();
    } finally {
      store.close();
    }
  });

  it("saves a fact from a review site when the category takes review sources", async () => {
    await writeImage();
    const reviews = { ...testCategory, sourceKinds: ["official", "review"] as const };
    const facts = {
      grinder_type: { value: "manual", unit: null, sources: [source()] },
      weight: { value: 512, unit: "g", sources: [source({ kind: "review", url: "https://review.example.com/x" })] },
    };
    const store = openCatalog(join(directory, "catalog.sqlite"), "grinders");
    try {
      await store.saveProduct(parseProduct(productFile({ facts }), reviews), reviews, directory);
      expect(store.readProducts()[0]?.facts["weight"]?.sources[0]?.kind).toBe("review");
    } finally {
      store.close();
    }
  });

  it("saves a product without market evidence when the category does not ask for it", async () => {
    await writeImage();
    const open = { ...testCategory, requireMarketEvidence: false };
    const store = openCatalog(join(directory, "catalog.sqlite"), "grinders");
    try {
      await store.saveProduct(parseProduct(productFile({ marketEvidence: null }), open), open, directory);
      expect(store.readProducts()[0]?.marketEvidence).toBeNull();
      await store.saveProduct(parseProduct(productFile(), testCategory), testCategory, directory);
      expect(store.readProducts()[0]?.marketEvidence?.kind).toBe("official");
    } finally {
      store.close();
    }
  });

  it("adds facts to a stored product without touching its images, sources or other facts", async () => {
    await writeImage();
    const store = openCatalog(join(directory, "catalog.sqlite"), "grinders");
    try {
      await store.saveProduct(parseProduct(productFile(), testCategory), testCategory, directory);
      const before = store.readProducts()[0];
      const patch = parseFactsPatch(
        {
          kind: "facts",
          products: [
            {
              slug: "example-hand-grinder",
              facts: {
                brew_methods: {
                  value: ["espresso"],
                  unit: null,
                  sources: [source({ url: "https://example.com/brew", excerpt: "For espresso" })],
                },
              },
            },
          ],
        },
        testCategory,
      );
      expect(store.addFacts(patch, testCategory)).toEqual([
        { slug: "example-hand-grinder", added: ["brew_methods"], replaced: [], kept: [] },
      ]);
      const after = store.readProducts()[0];
      expect(after?.facts["brew_methods"]?.value).toEqual(["espresso"]);
      expect(after?.facts["brew_methods"]?.sources[0]?.url).toBe("https://example.com/brew");
      expect(after?.facts["weight"]).toEqual(before?.facts["weight"]);
      expect(after?.images).toHaveLength(1);
      expect(after?.images[0]?.sha256).toBe(before?.images[0]?.sha256);
    } finally {
      store.close();
    }
  });

  it("keeps a fact that is already there unless asked to replace it, and drops old sources it no longer needs", async () => {
    await writeImage();
    const path = join(directory, "catalog.sqlite");
    const store = openCatalog(path, "grinders");
    const newer = (value: number) =>
      parseFactsPatch(
        {
          kind: "facts",
          products: [
            {
              slug: "example-hand-grinder",
              facts: {
                burr_diameter: {
                  value,
                  unit: "mm",
                  sources: [
                    source({ url: `https://example.com/newer-${String(value)}`, excerpt: `${String(value)} mm` }),
                  ],
                },
              },
            },
          ],
        },
        testCategory,
      );
    try {
      await store.saveProduct(parseProduct(productFile(), testCategory), testCategory, directory);
      expect(store.addFacts(newer(50), testCategory)[0]).toMatchObject({
        added: [],
        replaced: [],
        kept: ["burr_diameter"],
      });
      expect(store.readProducts()[0]?.facts["burr_diameter"]?.value).toBe(48);
      expect(store.addFacts(newer(50), testCategory, true)[0]).toMatchObject({ replaced: ["burr_diameter"], kept: [] });
      expect(store.readProducts()[0]?.facts["burr_diameter"]?.value).toBe(50);
    } finally {
      store.close();
    }
    const database = new Database(path, { readonly: true });
    const urls = database.prepare("SELECT url FROM sources").all() as { url: string }[];
    database.close();
    expect(urls.map((row) => row.url)).toContain("https://example.com/newer-50");
  });

  it("replaces a parameter that sources disagree on, dropping the old candidates, only when asked", async () => {
    await writeImage();
    const store = openCatalog(join(directory, "catalog.sqlite"), "grinders");
    try {
      const facts = { grinder_type: { value: "manual", unit: null, sources: [source()] } };
      const unresolvedFacts = [
        {
          key: "weight",
          candidates: [
            { value: 600, unit: "g", sources: [source({ url: "https://example.com/a" })] },
            { value: 700, unit: "g", sources: [source({ url: "https://example.com/b" })] },
          ],
        },
      ];
      await store.saveProduct(
        parseProduct(productFile({ facts, unresolvedFacts }), testCategory),
        testCategory,
        directory,
      );
      const patch = parseFactsPatch(
        {
          kind: "facts",
          products: [
            { slug: "example-hand-grinder", facts: { weight: { value: 650, unit: "g", sources: [source()] } } },
          ],
        },
        testCategory,
      );
      expect(store.addFacts(patch, testCategory)[0]?.kept).toEqual(["weight"]);
      expect(store.readProducts()[0]?.unresolvedFacts).toHaveLength(1);
      expect(store.addFacts(patch, testCategory, true)[0]?.replaced).toEqual(["weight"]);
      const [product] = store.readProducts();
      expect(product?.facts["weight"]?.value).toBe(650);
      expect(product?.unresolvedFacts).toEqual([]);
    } finally {
      store.close();
    }
  });

  it("reports a product that is not in the catalog and still handles the others", async () => {
    await writeImage();
    const store = openCatalog(join(directory, "catalog.sqlite"), "grinders");
    try {
      await store.saveProduct(parseProduct(productFile(), testCategory), testCategory, directory);
      const fact = { value: 100, unit: "g", sources: [source()] };
      const patch = parseFactsPatch(
        {
          kind: "facts",
          products: [
            { slug: "no-such-grinder", facts: { capacity: fact } },
            { slug: "example-hand-grinder", facts: { weight: fact } },
          ],
        },
        testCategory,
      );
      const results = store.addFacts(patch, testCategory, true);
      expect(results[0]?.slug).toBe("no-such-grinder");
      expect(results[0]?.error).toContain("no-such-grinder");
      expect(results[1]).toMatchObject({ slug: "example-hand-grinder", replaced: ["weight"] });
    } finally {
      store.close();
    }
  });

  it("replaces the whole product when it is ingested again, leaving no stale sources", async () => {
    await writeImage();
    const path = join(directory, "catalog.sqlite");
    const store = openCatalog(path, "grinders");
    try {
      await store.saveProduct(parseProduct(productFile(), testCategory), testCategory, directory);
      const relations = {
        series: "Hand",
        family: null,
        previousSlug: "example-old",
        variantSlugs: [],
        source: source(),
      };
      const facts = { grinder_type: { value: "manual", unit: null, sources: [source()] } };
      await store.saveProduct(parseProduct(productFile({ facts, relations }), testCategory), testCategory, directory);
      const products = store.readProducts();
      expect(products).toHaveLength(1);
      expect(Object.keys(products[0]?.facts ?? {})).toEqual(["grinder_type"]);
      expect(products[0]?.relations?.previousSlug).toBe("example-old");
    } finally {
      store.close();
    }
    const database = new Database(path, { readonly: true });
    const count = database.prepare("SELECT COUNT(*) AS n FROM sources").get() as { n: number };
    database.close();
    // 市场来源、在售来源、一个参数的来源、一张图的来源；关系的来源和关系存在一起，不进来源表
    expect(count.n).toBe(4);
  });

  it("files a product under the existing brand when the name differs only in case, and drops brands left empty", async () => {
    await writeImage();
    const store = openCatalog(join(directory, "catalog.sqlite"), "grinders");
    try {
      await store.saveBrands([{ name: "Hario", website: "https://www.hario.com", country: "JP", source: source() }]);
      await store.saveProduct(parseProduct(productFile({ brand: "HARIO" }), testCategory), testCategory, directory);
      expect(store.readProducts()[0]?.brand).toBe("Hario");
      await store.saveProduct(parseProduct(productFile({ brand: "Nobody" }), testCategory), testCategory, directory);
      await store.saveProduct(parseProduct(productFile({ brand: "hario" }), testCategory), testCategory, directory);
      expect(store.readBrands().map((brand) => [brand.name, brand.productCount])).toEqual([["Hario", 1]]);
    } finally {
      store.close();
    }
  });

  it("removes a product with everything attached to it, and reports products it does not have", async () => {
    await writeImage();
    const path = join(directory, "catalog.sqlite");
    const store = openCatalog(path, "grinders");
    try {
      await store.saveProduct(parseProduct(productFile({ brand: "Nobody" }), testCategory), testCategory, directory);
      expect(store.deleteProduct("example-hand-grinder")).toBe(true);
      expect(store.deleteProduct("example-hand-grinder")).toBe(false);
      expect(store.readProducts()).toEqual([]);
      expect(store.readBrands()).toEqual([]);
    } finally {
      store.close();
    }
    const database = new Database(path, { readonly: true });
    const count = database.prepare("SELECT COUNT(*) AS n FROM sources").get() as { n: number };
    database.close();
    expect(count.n).toBe(0);
  });

  it("keeps brand details even before any of the brand's products arrive", async () => {
    const store = openCatalog(join(directory, "catalog.sqlite"), "grinders");
    try {
      await store.saveBrands([
        { name: "Comandante", website: "https://www.comandantegrinder.com", country: "DE", source: source() },
      ]);
      expect(store.readBrands()).toEqual([
        {
          name: "Comandante",
          website: "https://www.comandantegrinder.com",
          country: "DE",
          source: source(),
          productCount: 0,
          logo: null,
          icon: null,
        },
      ]);
    } finally {
      store.close();
    }
  });

  it("saves brand logos and icons, vector logos included, and replaces them by role", async () => {
    mkdirSync(join(directory, "logos"), { recursive: true });
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="50"><rect width="200" height="50" fill="#111"/></svg>';
    writeFileSync(join(directory, "logos", "logo.svg"), svg);
    await sharp({ create: { width: 128, height: 128, channels: 4, background: "#d62f45" } })
      .png()
      .toFile(join(directory, "logos", "icon.png"));
    const store = openCatalog(join(directory, "catalog.sqlite"), "grinders");
    try {
      await store.saveBrands(
        [
          {
            name: "Comandante",
            website: "https://www.comandantegrinder.com",
            country: "DE",
            source: source(),
            logo: { path: "logos/logo.svg", source: source() },
            icon: null,
          },
        ],
        directory,
      );
      await store.saveBrandLogos(
        [{ brand: "Comandante", logo: null, icon: { path: "logos/icon.png", source: source() }, notes: null }],
        directory,
      );
      const [brand] = store.readBrands();
      expect(brand?.logo?.mimeType).toBe("image/svg+xml");
      expect(brand?.icon).toMatchObject({ mimeType: "image/png", width: 128, height: 128 });
      await expect(
        store.saveBrandLogos(
          [{ brand: "Nobody", logo: { path: "logos/logo.svg", source: source() }, icon: null, notes: null }],
          directory,
        ),
      ).rejects.toThrow("主库里没有品牌");
    } finally {
      store.close();
    }
  });

  it("measures a logo without its empty border and tells whether it has a see-through background", async () => {
    mkdirSync(join(directory, "logos"), { recursive: true });
    const bar = { input: { create: { width: 200, height: 40, channels: 4 as const, background: "#111111" } } };
    await sharp({ create: { width: 300, height: 300, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
      .composite([bar])
      .png()
      .toFile(join(directory, "logos", "padded.png"));
    await sharp({ create: { width: 300, height: 100, channels: 3, background: "#ffffff" } })
      .composite([bar])
      .jpeg()
      .toFile(join(directory, "logos", "boxed.jpg"));
    const padded = await readAndInspectBrandImage({ path: "logos/padded.png", source: source() }, directory);
    const boxed = await readAndInspectBrandImage({ path: "logos/boxed.jpg", source: source() }, directory);
    expect(await inspectLogoShape(padded)).toEqual({ width: 200, height: 40, opaque: false });
    expect(await inspectLogoShape(boxed)).toMatchObject({ opaque: true });
  });

  it("does not write through a read-only store", async () => {
    const path = join(directory, "catalog.sqlite");
    openCatalog(path, "grinders").close();
    const store = openCatalog(path, "grinders", { readonly: true });
    try {
      await expect(
        store.saveProduct(parseProduct(productFile(), testCategory), testCategory, directory),
      ).rejects.toThrow("read-only");
    } finally {
      store.close();
    }
  });
});

describe("schema upgrade", () => {
  /** 旧版最早的结构（版本 1），和本机旧主库一样。 */
  function createVersionOneDatabase(path: string): void {
    const database = new Database(path);
    database.exec(`
      CREATE TABLE catalog_metadata (singleton INTEGER PRIMARY KEY CHECK (singleton = 1), site_id TEXT NOT NULL, schema_version INTEGER NOT NULL CHECK (schema_version = 1));
      CREATE TABLE brands (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE);
      CREATE TABLE sources (id INTEGER PRIMARY KEY, url TEXT NOT NULL, title TEXT NOT NULL, retrieved_at TEXT NOT NULL, excerpt TEXT NOT NULL);
      CREATE TABLE products (slug TEXT PRIMARY KEY, brand_id INTEGER NOT NULL REFERENCES brands(id), model TEXT NOT NULL, aliases_json TEXT NOT NULL, official_url TEXT NOT NULL, availability TEXT NOT NULL);
      CREATE TABLE product_sources (product_slug TEXT NOT NULL REFERENCES products(slug) ON DELETE CASCADE, role TEXT NOT NULL, source_id INTEGER NOT NULL REFERENCES sources(id), PRIMARY KEY (product_slug, role));
      CREATE TABLE parameters (id INTEGER PRIMARY KEY, product_slug TEXT NOT NULL REFERENCES products(slug) ON DELETE CASCADE, key TEXT NOT NULL, value_type TEXT NOT NULL, value_json TEXT NOT NULL, unit TEXT, number_value REAL, range_min REAL, range_max REAL, text_value TEXT, boolean_value INTEGER, UNIQUE (product_slug, key));
      CREATE TABLE parameter_sources (parameter_id INTEGER NOT NULL REFERENCES parameters(id) ON DELETE CASCADE, ordinal INTEGER NOT NULL, source_id INTEGER NOT NULL REFERENCES sources(id), PRIMARY KEY (parameter_id, ordinal));
      CREATE TABLE unresolved_candidates (id INTEGER PRIMARY KEY, product_slug TEXT NOT NULL REFERENCES products(slug) ON DELETE CASCADE, key TEXT NOT NULL, ordinal INTEGER NOT NULL, value_json TEXT NOT NULL, unit TEXT, UNIQUE (product_slug, key, ordinal));
      CREATE TABLE candidate_sources (candidate_id INTEGER NOT NULL REFERENCES unresolved_candidates(id) ON DELETE CASCADE, ordinal INTEGER NOT NULL, source_id INTEGER NOT NULL REFERENCES sources(id), PRIMARY KEY (candidate_id, ordinal));
      CREATE TABLE product_images (id INTEGER PRIMARY KEY, product_slug TEXT NOT NULL REFERENCES products(slug) ON DELETE CASCADE, ordinal INTEGER NOT NULL, bytes BLOB NOT NULL, mime_type TEXT NOT NULL, sha256 TEXT NOT NULL, width INTEGER NOT NULL, height INTEGER NOT NULL, alt TEXT NOT NULL, source_id INTEGER NOT NULL REFERENCES sources(id), UNIQUE (product_slug, ordinal));
      INSERT INTO catalog_metadata VALUES (1, 'grinders', 1);
      INSERT INTO brands (id, name) VALUES (1, 'Baratza');
      INSERT INTO sources (id, url, title, retrieved_at, excerpt) VALUES (1, 'https://www.baratza.com/encore', 'Encore', '2026-09-26', 'Encore');
      INSERT INTO products VALUES ('baratza-encore', 1, 'Encore', '[]', 'https://www.baratza.com/encore', 'available');
      INSERT INTO product_sources VALUES ('baratza-encore', 'market', 1);
    `);
    database.pragma(`application_id = ${String(APPLICATION_ID)}`);
    database.pragma("user_version = 1");
    database.close();
  }

  it("upgrades an old database once, backing it up first, and treats old sources as official", () => {
    const path = join(directory, "catalog.sqlite");
    createVersionOneDatabase(path);

    const readonly = openCatalog(path, "grinders", { readonly: true });
    expect(() => readonly.readProducts()).toThrow("open it once for writing");
    readonly.close();

    const store = openCatalog(path, "grinders");
    try {
      expect(store.readProducts()[0]?.marketEvidence?.kind).toBe("official");
      expect(store.readBrands()[0]).toMatchObject({ name: "Baratza", website: null, productCount: 1 });
    } finally {
      store.close();
    }
    expect(readdirSync(join(directory, "migration-backups"))).toHaveLength(1);

    const database = new Database(path, { readonly: true });
    expect(database.pragma("user_version", { simple: true })).toBe(SCHEMA_VERSION);
    const index = database
      .prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND name = 'product_images_source'")
      .get();
    expect(index).toEqual({ name: "product_images_source" });
    database.close();
  });

  it("rebuilds the sources table so an upgraded database takes review sources, keeping every link", async () => {
    const path = join(directory, "catalog.sqlite");
    createVersionOneDatabase(path);
    await writeImage();
    const reviews = { ...testCategory, sourceKinds: ["official", "retailer", "review"] as const };
    const facts = {
      weight: { value: 512, unit: "g", sources: [source({ kind: "review", url: "https://review.example.com/x" })] },
    };
    const store = openCatalog(path, "grinders");
    try {
      // 升级前的产品和它的市场证明还连着原来的来源
      expect(store.readProducts()[0]?.marketEvidence?.url).toBe("https://www.baratza.com/encore");
      await store.saveProduct(parseProduct(productFile({ facts }), reviews), reviews, directory);
      const saved = store.readProducts().find((product) => product.slug === "example-hand-grinder");
      expect(saved?.facts["weight"]?.sources[0]?.kind).toBe("review");
    } finally {
      store.close();
    }
    const database = new Database(path, { readonly: true });
    expect(database.prepare("PRAGMA foreign_key_check").all()).toEqual([]);
    const table = database.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'sources'").get() as {
      readonly sql: string;
    };
    expect(table.sql).toContain("'review'");
    database.close();
  });

  it("turns brand country names into two-letter codes and clears ones it cannot read", () => {
    const database = new Database(":memory:");
    database.exec("CREATE TABLE brands (id INTEGER PRIMARY KEY, name TEXT, country TEXT)");
    database.exec(
      "INSERT INTO brands VALUES (1, 'Ceado', 'Italy'), (2, 'Hario', 'JP'), (3, 'Old', 'Atlantis'), (4, 'New', NULL)",
    );
    convertBrandCountries(database);
    const rows = database.prepare("SELECT name, country FROM brands ORDER BY id").all();
    database.close();
    expect(rows).toEqual([
      { name: "Ceado", country: "IT" },
      { name: "Hario", country: "JP" },
      { name: "Old", country: null },
      { name: "New", country: null },
    ]);
  });

  it("writes a verified backup without overwriting existing files", async () => {
    const path = join(directory, "catalog.sqlite");
    openCatalog(path, "grinders").close();
    const store = openCatalog(path, "grinders", { readonly: true });
    try {
      const target = join(directory, "backup.sqlite");
      await store.backup(target);
      expect(existsSync(target)).toBe(true);
      await expect(store.backup(target)).rejects.toThrow("already exists");
    } finally {
      store.close();
    }
  });
});
