import { describe, expect, it } from "vitest";
import { parseProduct, type StoredProduct } from "@wiki-forge/catalog";
import { productFile, source, testCategory } from "../../../../packages/catalog/src/test-fixtures.js";
import { formatStatus, summarizeCatalog } from "./status.js";

function stored(slug: string, brand: string, withImage: boolean): StoredProduct {
  const product = parseProduct(productFile({ slug, brand }), testCategory);
  const image = {
    bytes: new Uint8Array([1]),
    mimeType: "image/png" as const,
    sha256: "x",
    width: 1,
    height: 1,
    alt: "a",
    source: source(),
  };
  return { ...product, images: withImage ? [image] : [] };
}

describe("summarizeCatalog", () => {
  it("groups products by brand and lists why some cannot go on the site yet", () => {
    const status = summarizeCatalog(
      [stored("a-one", "Alpha", true), stored("a-two", "Alpha", false)],
      [
        {
          name: "Alpha",
          website: "https://alpha.example",
          country: "IT",
          source: source(),
          productCount: 2,
          logo: null,
          icon: null,
        },
        {
          name: "Beta",
          website: "https://beta.example",
          country: null,
          source: source(),
          productCount: 0,
          logo: null,
          icon: null,
        },
      ],
      testCategory,
      "en",
    );
    expect(status.total).toBe(2);
    expect(status.publishable).toBe(1);
    expect(status.brands.map((brand) => [brand.name, brand.total, brand.publishable])).toEqual([
      ["Alpha", 2, 1],
      ["Beta", 0, 0],
    ]);
    expect(status.brands[0]?.slugs).toEqual(["a-one", "a-two"]);
    expect(formatStatus(status)).toContain("- a-two：还没有产品图");
  });
});
