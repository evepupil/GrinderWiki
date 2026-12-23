import { describe, expect, it } from "vitest";
import type { ProductFact, SourceEvidence, StoredProduct } from "@wiki-forge/catalog";
import { cleanQuote, groupSources, toSiteProduct, toSiteSpec } from "./site-data.js";

function source(url: string, excerpt: string, overrides: Partial<SourceEvidence> = {}): SourceEvidence {
  return { url, title: "Page", retrievedAt: "2026-09-29T10:00:00Z", excerpt, kind: "official", ...overrides };
}

describe("groupSources", () => {
  it("numbers each web page once and keeps every parameter's own quote", () => {
    const facts: Record<string, ProductFact> = {
      weight: { value: 640, unit: "g", sources: [source("https://a.com/p", "Weight 640 g")] },
      burr_diameter: {
        value: 48,
        unit: "mm",
        sources: [source("https://a.com/p", "48 mm burrs"), source("https://b.com/r", "48mm", { kind: "retailer" })],
      },
    };
    const { sources, citations } = groupSources(facts);
    expect(sources).toEqual([
      { url: "https://a.com/p", title: "Page", retrievedAt: "2026-09-29", kind: "official" },
      { url: "https://b.com/r", title: "Page", retrievedAt: "2026-09-29", kind: "retailer" },
    ]);
    expect(citations).toEqual({
      burr_diameter: [
        { source: 0, quote: "48 mm burrs" },
        { source: 1, quote: "48mm" },
      ],
      weight: [{ source: 0, quote: "Weight 640 g" }],
    });
  });
});

describe("cleanQuote", () => {
  it("removes Chinese notes left in old English excerpts", () => {
    expect(cleanQuote("Weight: 640g（官网规格表）；Capacity：35g")).toBe("Weight: 640g; Capacity: 35g");
  });

  it("keeps Japanese and Chinese pages' own words, only joining lines", () => {
    expect(cleanQuote("取扱説明書")).toBe("取扱説明書");
    expect(cleanQuote("ホッパーに入るコーヒー:\n15ｇ")).toBe("ホッパーに入るコーヒー: 15ｇ");
    expect(cleanQuote("研磨豆量：30-35g")).toBe("研磨豆量：30-35g");
    expect(cleanQuote("標準価格 | ￥5,000（税抜）")).toBe("標準価格 | ￥5,000（税抜）");
    expect(cleanQuote("制品素材 TPE（热塑性弹性体）")).toBe("制品素材 TPE（热塑性弹性体）");
  });
});

describe("toSiteSpec", () => {
  it("shapes each value type for the site", () => {
    expect(toSiteSpec({ value: { min: 35, max: 40 }, unit: "g", sources: [] }, undefined)).toEqual({
      kind: "range",
      min: 35,
      max: 40,
      unit: "g",
    });
    expect(toSiteSpec({ value: ["espresso"], unit: null, sources: [] }, undefined)).toEqual({
      kind: "multiselect",
      value: ["espresso"],
    });
    expect(
      toSiteSpec(
        { value: "flat", unit: null, sources: [] },
        {
          key: "burr_shape",
          label: "Shape",
          description: "d",
          group: "g",
          type: "enum",
          unit: null,
          options: ["flat"],
          sortable: false,
        },
      ),
    ).toEqual({ kind: "enum", value: "flat" });
  });
});

describe("toSiteProduct", () => {
  const evidence = source("https://a.com/p", "Weight 640 g");
  const product: StoredProduct = {
    slug: "acme-one",
    brand: "Acme",
    model: "One",
    aliases: [],
    officialUrl: "https://a.com/p",
    marketEvidence: evidence,
    availability: "available",
    availabilitySource: evidence,
    facts: { weight: { value: 640, unit: "g", sources: [evidence] } },
    unresolvedFacts: [
      { key: "height", candidates: [] },
      { key: "capacity", candidates: [] },
    ],
    images: [],
    relations: null,
  };

  it("lists the parameters whose sources disagree, by key only and in a stable order", () => {
    const site = toSiteProduct(product, new Map(), []);
    expect(site.disputed).toEqual(["capacity", "height"]);
    expect(Object.keys(site.specs)).toEqual(["weight"]);
  });

  it("has an empty list when no parameter is disputed", () => {
    expect(toSiteProduct({ ...product, unresolvedFacts: [] }, new Map(), []).disputed).toEqual([]);
  });

  it("exports series and lineage relations without internal source notes", () => {
    expect(toSiteProduct(product, new Map(), []).relations).toBeNull();
    const withRelations: StoredProduct = {
      ...product,
      relations: {
        series: "Sculptor",
        family: null,
        previousSlug: "acme-zero",
        variantSlugs: ["acme-one-pro"],
        source: evidence,
      },
    };
    expect(toSiteProduct(withRelations, new Map(), []).relations).toEqual({
      series: "Sculptor",
      family: null,
      previousSlug: "acme-zero",
      variantSlugs: ["acme-one-pro"],
    });
  });
});

describe("toSiteProduct images", () => {
  const evidence = source("https://a.com/p", "Weight 640 g");
  const product: StoredProduct = {
    slug: "acme-one",
    brand: "Acme",
    model: "One",
    aliases: [],
    officialUrl: "https://a.com/p",
    marketEvidence: evidence,
    availability: "available",
    availabilitySource: evidence,
    facts: {},
    unresolvedFacts: [],
    images: [],
    relations: null,
  };
  const photo = (src: string) => ({ src, width: 800, height: 600, alt: "Front", opaque: true, background: "#ffffff" });

  it("uses the first photo as the main image and keeps all of them in order", () => {
    const site = toSiteProduct(product, new Map(), [
      photo("/products/acme-one.webp"),
      photo("/products/acme-one.2.webp"),
    ]);
    expect(site.image?.src).toBe("/products/acme-one.webp");
    expect(site.gallery.map((image) => image.src)).toEqual(["/products/acme-one.webp", "/products/acme-one.2.webp"]);
  });

  it("has no main image and an empty gallery without photos", () => {
    const site = toSiteProduct(product, new Map(), []);
    expect(site.image).toBeNull();
    expect(site.gallery).toEqual([]);
  });
});
