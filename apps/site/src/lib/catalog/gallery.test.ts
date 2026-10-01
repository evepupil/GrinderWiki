import { describe, expect, it } from "vitest";
import { testI18n } from "@/lib/site/test-site";
import { photoAlt, productImages, stepIndex } from "./gallery";

const photo = (src: string) => ({ src, width: 800, height: 600, alt: `Photo ${src}`, opaque: true, background: null });
const main = photo("/products/a.webp");
const side = photo("/products/a.2.webp");

describe("productImages", () => {
  it("returns the whole gallery in order when the data has one", () => {
    expect(productImages({ image: main, gallery: [main, side] })).toEqual([main, side]);
  });

  it("falls back to the main image for data that has no gallery", () => {
    expect(productImages({ image: main, gallery: [] })).toEqual([main]);
  });

  it("returns nothing for a product without photos", () => {
    expect(productImages({ image: null, gallery: [] })).toEqual([]);
  });
});

describe("stepIndex", () => {
  it("moves forward and backward and wraps around at both ends", () => {
    expect(stepIndex(0, 1, 3)).toBe(1);
    expect(stepIndex(2, 1, 3)).toBe(0);
    expect(stepIndex(0, -1, 3)).toBe(2);
    expect(stepIndex(1, -1, 3)).toBe(0);
  });

  it("stays at zero when there is nothing to step through", () => {
    expect(stepIndex(0, 1, 0)).toBe(0);
  });
});

describe("photoAlt", () => {
  it("keeps the image's own English caption on the default language", () => {
    expect(photoAlt(testI18n(), side, "Acme One", 1, 2)).toBe("Photo /products/a.2.webp");
  });

  it("writes the product name with the photo number on other languages, and no number for a single photo", () => {
    const de = testI18n("de");
    expect(photoAlt(de, side, "Acme One", 1, 2)).toContain("Acme One");
    expect(photoAlt(de, side, "Acme One", 1, 2)).toMatch(/2/);
    expect(photoAlt(de, main, "Acme One", 0, 1)).toContain("Acme One");
  });
});
