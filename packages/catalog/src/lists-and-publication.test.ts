import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseInputFile } from "./input.js";
import { InputError } from "./issues.js";
import { publicationIssues } from "./publication.js";
import { parseCategory } from "./schema/category.js";
import { parseBrandList, parseModelList } from "./schema/lists.js";
import { parseProduct } from "./schema/product.js";
import { looksAnnotated } from "./language.js";
import { productFile, source, testCategory } from "./test-fixtures.js";
import type { StoredProduct } from "./types.js";

const brand = {
  name: "Comandante",
  website: "https://www.comandantegrinder.com",
  country: "DE",
  source: source({ url: "https://www.comandantegrinder.com/about" }),
  catalogUrl: "https://www.comandantegrinder.com/shop",
  segments: ["manual"],
  usMarket: "yes",
  notes: null,
};

function pathsOf(parse: () => unknown): string[] {
  try {
    parse();
  } catch (error) {
    if (error instanceof InputError) return error.issues.map((issue) => issue.path);
    throw error;
  }
  return [];
}

describe("brand and model lists", () => {
  it("accepts a brand list and flags repeated brands", () => {
    expect(parseBrandList({ kind: "brands", brands: [brand] }, testCategory).brands[0]?.country).toBe("DE");
    expect(
      pathsOf(() => parseBrandList({ kind: "brands", brands: [{ ...brand, country: "Germany" }] }, testCategory)),
    ).toEqual(["brands.0.country"]);
    expect(
      pathsOf(() =>
        parseBrandList({ kind: "brands", brands: [brand, { ...brand, name: " comandante " }] }, testCategory),
      ),
    ).toEqual(["brands.0.name", "brands.1.name"]);
  });

  it("asks whether a brand sells in the US unless the category turns market evidence off", () => {
    const withoutMarket = Object.fromEntries(Object.entries(brand).filter(([key]) => key !== "usMarket"));
    expect(pathsOf(() => parseBrandList({ kind: "brands", brands: [withoutMarket] }, testCategory))).toEqual([
      "brands.0.usMarket",
    ]);
    const open = { ...testCategory, requireMarketEvidence: false };
    expect(parseBrandList({ kind: "brands", brands: [withoutMarket] }, open).brands[0]?.usMarket).toBeNull();
    expect(parseBrandList({ kind: "brands", brands: [brand] }, open).brands[0]?.usMarket).toBe("yes");
  });

  it("checks product lines against the category and allows any when it lists none", () => {
    const blade = { ...brand, segments: ["blade"] };
    expect(pathsOf(() => parseBrandList({ kind: "brands", brands: [blade] }, testCategory))).toEqual([
      "brands.0.segments.0",
    ]);
    const { brandSegments, ...openCategory } = testCategory;
    expect(brandSegments).toEqual(["electric", "manual"]);
    expect(parseBrandList({ kind: "brands", brands: [blade] }, openCategory).brands[0]?.segments).toEqual(["blade"]);
  });

  it("requires a catalog source for a model list and unique slugs", () => {
    const model = {
      model: "C40 MK4",
      slug: "comandante-c40-mk4",
      officialUrl: "https://www.comandantegrinder.com/c40",
      availability: "available",
      notes: null,
    };
    const list = { kind: "models", brand: "Comandante", models: [model], sources: [source()] };
    expect(parseModelList(list).models).toHaveLength(1);
    expect(pathsOf(() => parseModelList({ ...list, sources: [] }))).toEqual(["sources"]);
    expect(pathsOf(() => parseModelList({ ...list, models: [model, model] }))).toEqual([
      "models.0.slug",
      "models.1.slug",
    ]);
  });

  it("dispatches a file by its kind marker", () => {
    expect(parseInputFile({ kind: "brands", brands: [brand] }, testCategory).kind).toBe("brands");
    expect(parseInputFile(productFile(), testCategory).kind).toBe("product");
    expect(pathsOf(() => parseInputFile({ brands: [brand] }, testCategory))).toEqual(["kind"]);
  });
});

describe("publicationIssues", () => {
  function stored(overrides: Partial<StoredProduct> = {}): StoredProduct {
    const product = parseProduct(productFile(), testCategory);
    const image = {
      bytes: new Uint8Array([1]),
      mimeType: "image/png" as const,
      sha256: "x",
      width: 1,
      height: 1,
      alt: "a",
      source: source(),
    };
    return { ...product, images: [image], ...overrides };
  }

  it("passes a product with enough sourced facts, the required type and an image", () => {
    expect(publicationIssues(stored(), testCategory, "en")).toEqual([]);
  });

  it("holds back a product without market evidence only when the category asks for it", () => {
    expect(publicationIssues(stored({ marketEvidence: null }), testCategory, "en")).toEqual([
      "还没有证明这款买得到的来源",
    ]);
    const open = { ...testCategory, requireMarketEvidence: false };
    expect(publicationIssues(stored({ marketEvidence: null }), open, "en")).toEqual([]);
  });

  it("explains what is missing before a product can go on the site", () => {
    const product = stored();
    const rest = Object.fromEntries(
      Object.entries(product.facts).filter(([key]) => key !== "grinder_type" && key !== "burr_diameter"),
    );
    expect(publicationIssues(stored({ facts: rest, images: [] }), testCategory, "en")).toEqual([
      "grinder_type：必填参数还没有确定的值",
      "有来源的参数只有 2 个，至少要 3 个",
      "还没有产品图",
    ]);
  });

  it("asks for text values and image descriptions in the site's default language", () => {
    const product = stored();
    const burrs = { value: "セラミック", unit: null, sources: [source({ excerpt: "刃：セラミック" })] };
    const japanese = stored({
      facts: { ...product.facts, burr_material: burrs },
      images: product.images.map((image) => ({ ...image, alt: "正面主图" })),
    });
    expect(publicationIssues(japanese, testCategory, "en")).toEqual([
      "burr_material：参数值「セラミック」要用网站默认语言写，原文放在引用里",
      "第 1 张图的说明「正面主图」要用网站默认语言写",
    ]);
    expect(publicationIssues(japanese, testCategory, "ja")).toEqual([]);
  });

  it("does not count conflicting values as confirmed", () => {
    const product = stored();
    const unresolvedFacts = [{ key: "grinder_type", candidates: [] }];
    expect(publicationIssues({ ...product, unresolvedFacts }, testCategory, "en")).toContain(
      "grinder_type：必填参数还没有确定的值",
    );
  });
});

describe("looksAnnotated", () => {
  it("spots notes added to an English quote but keeps Japanese and Chinese pages' own words", () => {
    expect(looksAnnotated("Weight 5 kg（官网规格表）")).toBe(true);
    expect(looksAnnotated("（PDF p.2）RPM: 450")).toBe(true);
    expect(looksAnnotated("Weight 5 kg")).toBe(false);
    expect(looksAnnotated("コーヒー 24ｇ /2人用")).toBe(false);
    expect(looksAnnotated("研磨豆量：30-35g 容量會因為豆種與烘焙略有不同")).toBe(false);
    // 日文、中文页面的原话：数字、单位、缩写后面跟着全角括号是原文，不是批注
    expect(looksAnnotated("標準価格 | ￥5,000（税抜）")).toBe(false);
    expect(looksAnnotated("全长 150mm（含入口）")).toBe(false);
    expect(looksAnnotated("制品素材 TPE（热塑性弹性体）")).toBe(false);
    expect(looksAnnotated("Weight: 640g（官网规格表）；Capacity：35g")).toBe(true);
  });
});

describe("site category files", () => {
  // 模板里只有样例站；站点仓库里还有它自己的站，一起查。
  const sitesDirectory = new URL("../../../sites/", import.meta.url);
  const sites = readdirSync(sitesDirectory).filter((name) =>
    existsSync(new URL(`${name}/category.json`, sitesDirectory)),
  );

  it("keeps official sources among the kinds a category takes", () => {
    const base: unknown = JSON.parse(readFileSync(new URL("example/category.json", sitesDirectory), "utf8"));
    const withKinds = (sourceKinds: unknown) => ({ ...(base as Record<string, unknown>), sourceKinds });
    expect(parseCategory(withKinds(["official", "review"])).sourceKinds).toEqual(["official", "review"]);
    expect(parseCategory(base).sourceKinds).toBeUndefined();
    expect(() => parseCategory(withKinds(["review"]))).toThrow(InputError);
    expect(() => parseCategory(withKinds(["official", "official"]))).toThrow(InputError);
    expect(() => parseCategory(withKinds(["official", "forum"]))).toThrow(InputError);
  });

  it("parses every site's category definition", () => {
    expect(sites).toContain("example");
    for (const site of sites) {
      const raw: unknown = JSON.parse(readFileSync(new URL(`${site}/category.json`, sitesDirectory), "utf8"));
      expect(parseCategory(raw).parameters.length).toBeGreaterThan(0);
    }
  });
});
