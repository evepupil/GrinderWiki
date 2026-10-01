import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { CategoryDefinition, SourceEvidence, StoredImage, StoredProduct } from "@wiki-forge/catalog";
import { exportSiteData, imageFileName, type ExportTarget } from "./index.js";

const evidence: SourceEvidence = {
  url: "https://a.com/p",
  title: "Page",
  retrievedAt: "2026-09-29T10:00:00Z",
  excerpt: "Electric grinder",
  kind: "official",
};

const category: CategoryDefinition = {
  id: "grinders",
  schemaVersion: 1,
  name: "Grinders",
  groups: [{ key: "basic", label: "Basic" }],
  parameters: [
    {
      key: "grinder_type",
      label: "Type",
      description: "Drive",
      group: "basic",
      type: "enum",
      unit: null,
      options: ["electric", "manual"],
      sortable: false,
    },
  ],
  listFields: [],
  requiredFields: ["grinder_type"],
  minimumFacts: 1,
};

const SHADES = ["#ffffff", "#eeeeee", "#dddddd"];

async function photo(color: string): Promise<StoredImage> {
  const png = await sharp({ create: { width: 40, height: 30, channels: 3, background: color } })
    .png()
    .toBuffer();
  return {
    bytes: png,
    mimeType: "image/png",
    sha256: color,
    width: 40,
    height: 30,
    alt: "Front view",
    source: evidence,
  };
}

async function product(slug: string, photos: number): Promise<StoredProduct> {
  return {
    slug,
    brand: "Acme",
    model: slug,
    aliases: [],
    officialUrl: "https://a.com/p",
    marketEvidence: evidence,
    availability: "available",
    availabilitySource: evidence,
    facts: { grinder_type: { value: "electric", unit: null, sources: [evidence] } },
    unresolvedFacts: [],
    images: await Promise.all(Array.from({ length: photos }, (_, index) => photo(SHADES[index] ?? "#cccccc"))),
    relations: null,
  };
}

let root = "";
let target: ExportTarget;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "export-test-"));
  mkdirSync(join(root, "products"));
  target = {
    dataFile: join(root, "data", "catalog.json"),
    imageDirectory: join(root, "products"),
    imagePublicPath: "/products",
    defaultLocale: "en",
    brandImageDirectory: join(root, "brand-marks"),
    brandImagePublicPath: "/brand-marks",
  };
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe("imageFileName", () => {
  it("keeps the plain name for the main photo and numbers the others with a dot a slug cannot contain", () => {
    expect(imageFileName("acme-one", 0)).toBe("acme-one.webp");
    expect(imageFileName("acme-one", 1)).toBe("acme-one.2.webp");
    expect(imageFileName("acme-one", 2)).toBe("acme-one.3.webp");
  });
});

describe("exportSiteData photos", () => {
  it("writes every photo of a product and lists them in order in the data file", async () => {
    await exportSiteData([await product("acme-one", 3), await product("acme-two", 1)], [], category, target);
    expect(readdirSync(target.imageDirectory).sort()).toEqual([
      "acme-one.2.webp",
      "acme-one.3.webp",
      "acme-one.webp",
      "acme-two.webp",
    ]);
    const data = JSON.parse(readFileSync(target.dataFile, "utf8")) as {
      products: { slug: string; image: { src: string }; gallery: { src: string }[] }[];
    };
    const one = data.products.find((item) => item.slug === "acme-one");
    expect(one?.image.src).toBe("/products/acme-one.webp");
    expect(one?.gallery.map((image) => image.src)).toEqual([
      "/products/acme-one.webp",
      "/products/acme-one.2.webp",
      "/products/acme-one.3.webp",
    ]);
  });

  it("removes photos left over from an earlier export", async () => {
    writeFileSync(join(target.imageDirectory, "acme-one.4.webp"), "old");
    writeFileSync(join(target.imageDirectory, "gone-product.webp"), "old");
    await exportSiteData([await product("acme-one", 2)], [], category, target);
    expect(readdirSync(target.imageDirectory).sort()).toEqual(["acme-one.2.webp", "acme-one.webp"]);
  });
});
