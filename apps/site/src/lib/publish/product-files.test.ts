import { describe, expect, it } from "vitest";
import { choice, makeProduct, num } from "@/lib/catalog/test-fixtures";
import type { Product } from "@/lib/catalog/types";
import { testI18nAt } from "@/lib/site/test-site";
import { demoteHeadings, llmsFullTxt, llmsTxt } from "./llms";
import { productJson, productJsonPath, productMarkdown, productMarkdownPath } from "./product-files";

const ORIGIN = "https://example.com";
const i18n = testI18nAt(ORIGIN);

const product: Product = makeProduct({
  slug: "acme-one",
  brand: "Acme",
  model: "One [Pro]",
  officialUrl: "https://acme.example/one",
  specs: { grinder_type: choice("electric"), burr_diameter: num(64), weight: num(4500) },
  sources: [
    { url: "https://acme.example/one", title: "Acme One", retrievedAt: "2026-09-28", kind: "official" },
    { url: "https://shop.example/one", title: "Shop page", retrievedAt: "2026-09-29", kind: "retailer" },
  ],
  citations: {
    burr_diameter: [{ source: 0, quote: "64 mm flat burrs" }],
    weight: [{ source: 1, quote: "Weight: 4.5 kg" }],
  },
});

describe("product data files", () => {
  it("sit next to the product page", () => {
    expect(productJsonPath(product)).toBe("/specs/acme-one.json");
    expect(productMarkdownPath(product)).toBe("/specs/acme-one.md");
  });

  it("carry the raw values with units, the text shown on the page and the numbered sources", () => {
    const data = productJson(i18n, product) as {
      url: string;
      checkedAt: string;
      specs: { key: string; value?: number; unit?: string; text: string; sources: number[] }[];
      sources: { id: number; kind: string }[];
    };
    expect(data.url).toBe(`${ORIGIN}/specs/acme-one/`);
    expect(data.checkedAt).toBe("2026-09-29");
    expect(data.specs.find((spec) => spec.key === "burr_diameter")).toMatchObject({
      value: 64,
      unit: "mm",
      sources: [1],
    });
    expect(data.specs.find((spec) => spec.key === "weight")).toMatchObject({ value: 4500, unit: "g", sources: [2] });
    expect(data.sources.map((source) => [source.id, source.kind])).toEqual([
      [1, "official"],
      [2, "retailer"],
    ]);
  });

  it("write a readable Markdown page with specs, source marks and the source list, escaping Markdown symbols", () => {
    const text = productMarkdown(i18n, product);
    expect(text.startsWith("# Acme One \\[Pro\\]\n")).toBe(true);
    expect(text).toContain("## Specifications");
    expect(text).toMatch(/- [^\n]+: 64 mm \[1\]/);
    expect(text).toContain(`<${ORIGIN}/specs/acme-one/>`);
    expect(text).toContain("## Sources");
    expect(text).toContain("1. [Acme One](https://acme.example/one)");
  });

  it("list every photo in the JSON file with the main photo first, and keep the main photo's own field", () => {
    const photo = (src: string) => ({ src, width: 800, height: 600, alt: "Front", opaque: true, background: null });
    const withPhotos = {
      ...product,
      image: photo("/products/acme-one.webp"),
      gallery: [photo("/products/acme-one.webp"), photo("/products/acme-one.2.webp")],
    };
    const data = productJson(i18n, withPhotos) as { image: string; images: string[] };
    expect(data.image).toBe(`${ORIGIN}/products/acme-one.webp`);
    expect(data.images).toEqual([`${ORIGIN}/products/acme-one.webp`, `${ORIGIN}/products/acme-one.2.webp`]);
    expect((productJson(i18n, product) as { images: string[] }).images).toEqual([]);
  });

  it("list what the manufacturer left out and what sources disagree on, without the parameters this product cannot have", () => {
    const disputed = { ...product, disputed: ["height"] };
    const data = productJson(i18n, disputed) as {
      notPublished: { key: string; name: string }[];
      disputed: { key: string; name: string }[];
    };
    const keys = data.notPublished.map((item) => item.key);
    expect(keys).toContain("capacity");
    expect(keys).toContain("grind_speed");
    expect(keys).not.toContain("height");
    expect(keys).not.toContain("handle");
    expect(keys).not.toContain("weight");
    expect(data.disputed).toEqual([{ key: "height", name: "Height" }]);

    const text = productMarkdown(i18n, disputed);
    expect(text).toMatch(/### Not published by the manufacturer\n\n[^\n]*Hopper/);
    expect(text).toMatch(/### Sources disagree, not shown\n\nHeight\n/);
  });

  it("write no disputed section when no parameter is disputed", () => {
    const text = productMarkdown(i18n, product);
    expect(text).toContain("### Not published by the manufacturer");
    expect(text).not.toContain("Sources disagree");
  });
});

describe("llms.txt", () => {
  it("opens with the site name and summary, then pages, products and the full-text link", () => {
    const text = llmsTxt(i18n, [product], 1);
    expect(text.startsWith("# Grinder Index\n\n> ")).toBe(true);
    expect(text).toContain(`- [Acme One [Pro]](${ORIGIN}/specs/acme-one/)`);
    expect(text).toContain(`([Markdown](${ORIGIN}/specs/acme-one.md), [JSON](${ORIGIN}/specs/acme-one.json))`);
    expect(text).toContain(`## Optional\n\n- [llms-full.txt](${ORIGIN}/llms-full.txt)`);
    // 数据页和整库下载的三个文件也列出来，给 AI 和程序找
    expect(text).toContain(`- [Data](${ORIGIN}/data/)`);
    expect(text).toContain(`${ORIGIN}/data/${i18n.site.config.id}.csv`);
    expect(text).toContain(`${ORIGIN}/data/${i18n.site.config.id}-sources.csv`);
    expect(text).toContain(`${ORIGIN}/data/${i18n.site.config.id}.json`);
  });

  it("puts every product's full text after the same opening, one heading level down", () => {
    const text = llmsFullTxt(i18n, [product, { ...product, slug: "acme-two", model: "Two" }], 1);
    expect(text).toContain("## Acme One \\[Pro\\]");
    expect(text).toContain("### Specifications");
    expect(text).toContain("## Acme Two");
    expect(text).not.toContain("## Optional");
    expect(demoteHeadings("# A\n## B\ntext # not a heading")).toBe("## A\n### B\ntext # not a heading");
  });
});
