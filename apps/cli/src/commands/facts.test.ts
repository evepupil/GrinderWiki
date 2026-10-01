import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { parseFactsPatch, parseProduct, type StoredProduct } from "@wiki-forge/catalog";
import { openCatalog } from "@wiki-forge/storage";
import { productFile, source, testCategory } from "../../../../packages/catalog/src/test-fixtures.js";
import type { SiteContext } from "../site-config.js";
import { previewFacts, runFacts } from "./facts.js";

const fact = (value: unknown, unit: string | null = null) => ({ value, unit, sources: [source()] });

function stored(slug: string, extra: Record<string, unknown> = {}): StoredProduct {
  const product = parseProduct(productFile({ slug, ...extra }), testCategory);
  return { ...product, images: [] };
}

describe("previewFacts", () => {
  const products = [stored("a-one"), stored("a-two")];

  it("tells which parameters would be added, which are already there and which product is missing", () => {
    const patches = parseFactsPatch(
      {
        kind: "facts",
        products: [
          { slug: "a-one", facts: { brew_methods: fact(["espresso"]), weight: fact(100, "g") } },
          { slug: "nobody", facts: { weight: fact(100, "g") } },
        ],
      },
      testCategory,
    );
    expect(previewFacts(products, patches, false)).toEqual([
      { slug: "a-one", added: ["brew_methods"], replaced: [], kept: ["weight"] },
      { slug: "nobody", added: [], replaced: [], kept: [], error: "主库里没有 nobody" },
    ]);
    expect(previewFacts(products, patches, true)[0]).toMatchObject({ added: ["brew_methods"], replaced: ["weight"] });
  });

  it("treats a parameter that sources disagree on as already there", () => {
    const disputed = stored("a-three", {
      facts: { grinder_type: fact("manual") },
      unresolvedFacts: [{ key: "weight", candidates: [fact(600, "g"), fact(700, "g")] }],
    });
    const patches = parseFactsPatch(
      { kind: "facts", products: [{ slug: "a-three", facts: { weight: fact(650, "g") } }] },
      testCategory,
    );
    expect(previewFacts([disputed], patches, false)[0]).toMatchObject({ kept: ["weight"] });
  });
});

describe("runFacts", () => {
  let directory = "";
  let site: SiteContext;

  beforeEach(async () => {
    directory = mkdtempSync(path.join(tmpdir(), "facts-cmd-"));
    mkdirSync(path.join(directory, "images"));
    await sharp({ create: { width: 4, height: 4, channels: 3, background: "#ffffff" } })
      .png()
      .toFile(path.join(directory, "images", "1.png"));
    site = {
      projectRoot: directory,
      siteId: "grinders",
      category: testCategory,
      databasePath: path.join(directory, "catalog.sqlite"),
    } as SiteContext;
    const store = openCatalog(site.databasePath, site.siteId);
    try {
      await store.saveProduct(parseProduct(productFile(), testCategory), testCategory, directory);
    } finally {
      store.close();
    }
  });

  afterEach(() => {
    rmSync(directory, { recursive: true, force: true });
  });

  function writePatch(body: unknown): string {
    const file = path.join(directory, "patch.json");
    writeFileSync(file, JSON.stringify(body));
    return file;
  }

  const patchFor = (facts: Record<string, unknown>) => ({
    kind: "facts",
    products: [{ slug: "example-hand-grinder", facts }],
  });

  it("writes the new parameters into the catalog", () => {
    const file = writePatch(patchFor({ brew_methods: fact(["filter"]) }));
    const [line] = runFacts(site, [file], { replace: false, dryRun: false });
    expect(line?.status).toBe("saved");
    expect(line?.message).toContain("补上 brew_methods");
    const store = openCatalog(site.databasePath, site.siteId, { readonly: true });
    try {
      expect(store.readProducts()[0]?.facts["brew_methods"]?.value).toEqual(["filter"]);
    } finally {
      store.close();
    }
  });

  it("only previews with --dry-run and leaves the catalog alone", () => {
    const file = writePatch(patchFor({ brew_methods: fact(["filter"]) }));
    const [line] = runFacts(site, [file], { replace: false, dryRun: true });
    expect(line?.status).toBe("preview");
    const store = openCatalog(site.databasePath, site.siteId, { readonly: true });
    try {
      expect(store.readProducts()[0]?.facts["brew_methods"]).toBeUndefined();
    } finally {
      store.close();
    }
  });

  it("fails a file that does not pass the checks and lists the problems", () => {
    const file = writePatch(patchFor({ unknown_param: fact(1) }));
    const [line] = runFacts(site, [file], { replace: false, dryRun: false });
    expect(line?.status).toBe("failed");
    expect(line?.message).toContain("品类定义里没有这个参数");
  });

  it("fails a file whose product is not in the catalog", () => {
    const body = { kind: "facts", products: [{ slug: "nobody", facts: { brew_methods: fact(["filter"]) } }] };
    const [line] = runFacts(site, [writePatch(body)], { replace: false, dryRun: false });
    expect(line?.status).toBe("failed");
    expect(line?.message).toContain("主库里没有 nobody");
  });
});
