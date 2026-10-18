import { describe, expect, it } from "vitest";
import { InputError } from "../issues.js";
import { productFile, source, testCategory } from "../test-fixtures.js";
import { parseProduct } from "./product.js";

function issuesOf(input: unknown): string[] {
  try {
    parseProduct(input, testCategory);
  } catch (error) {
    if (error instanceof InputError) return error.issues.map((issue) => issue.path);
    throw error;
  }
  return [];
}

describe("parseProduct", () => {
  it("converts the page's units to canonical units and keeps source kinds", () => {
    const product = parseProduct(productFile(), testCategory);
    expect(product.facts["weight"]).toMatchObject({ value: 589.7, unit: "g" });
    expect(product.facts["capacity"]).toMatchObject({ value: { min: 34, max: 39.7 }, unit: "g" });
    expect(product.facts["capacity"]?.sources[0]?.kind).toBe("retailer");
    expect(product.facts["grinder_type"]).toMatchObject({ value: "manual", unit: null });
  });

  it("lists every problem with the field it belongs to", () => {
    const facts = {
      grinder_type: { value: "hybrid", unit: null, sources: [source()] },
      weight: { value: 250, unit: "ml", sources: [source()] },
      burr_diameter: { value: 48, unit: null, sources: [source()] },
      mystery: { value: 1, unit: "mm", sources: [source()] },
    };
    expect(issuesOf(productFile({ facts }))).toEqual([
      "facts.grinder_type.value",
      "facts.weight.unit",
      "facts.burr_diameter.unit",
      "facts.mystery",
    ]);
  });

  it("requires a source kind on every source", () => {
    const withoutKind = Object.fromEntries(Object.entries(source()).filter(([key]) => key !== "kind"));
    const facts = { grinder_type: { value: "manual", unit: null, sources: [withoutKind] } };
    expect(issuesOf(productFile({ facts }))).toEqual(["facts.grinder_type.sources.0.kind"]);
  });

  it("takes review-site sources for facts only when the category allows them, and never for images", () => {
    const review = source({ kind: "review", url: "https://review.example.com/x" });
    const facts = { weight: { value: 512, unit: "g", sources: [review] } };
    expect(issuesOf(productFile({ facts }))).toEqual(["facts.weight.sources.0.kind"]);
    const reviews = { ...testCategory, sourceKinds: ["official", "retailer", "press", "review"] as const };
    expect(parseProduct(productFile({ facts }), reviews).facts["weight"]?.sources[0]?.kind).toBe("review");
    const images = [{ path: "images/1.png", alt: "Example grinder", source: review }];
    expect(() => parseProduct(productFile({ facts, images }), reviews)).toThrow(InputError);
    // 只收官方来源的品类，零售商的值也拦住
    const officialOnly = { ...testCategory, sourceKinds: ["official"] as const };
    expect(() => parseProduct(productFile(), officialOnly)).toThrow("只能用 official");
  });

  it("asks for market evidence unless the category turns it off", () => {
    expect(issuesOf(productFile({ marketEvidence: null }))).toEqual(["marketEvidence"]);
    const open = { ...testCategory, requireMarketEvidence: false };
    const withoutMarket = Object.fromEntries(Object.entries(productFile()).filter(([key]) => key !== "marketEvidence"));
    expect(parseProduct(withoutMarket, open).marketEvidence).toBeNull();
    expect(parseProduct(productFile({ marketEvidence: null }), open).marketEvidence).toBeNull();
    expect(parseProduct(productFile(), open).marketEvidence?.url).toBeDefined();
  });

  it("requires a source when availability is known", () => {
    expect(issuesOf(productFile({ availabilitySource: null }))).toEqual(["availabilitySource"]);
    expect(issuesOf(productFile({ availability: "unknown", availabilitySource: null }))).toEqual([]);
  });

  it("rejects units on non-numeric parameters and non-integer years", () => {
    const facts = {
      scale_dosing: { value: true, unit: "g", sources: [source()] },
      release_year: { value: 2024.5, unit: "year", sources: [source()] },
      manual_url: { value: "not a link", unit: null, sources: [source()] },
    };
    expect(issuesOf(productFile({ facts }))).toEqual([
      "facts.scale_dosing.unit",
      "facts.release_year.value",
      "facts.manual_url.value",
    ]);
  });

  it("keeps conflicting values out of the confirmed facts", () => {
    const conflict = {
      key: "weight",
      candidates: [
        { value: 1.3, unit: "lb", sources: [source()] },
        { value: 640, unit: "g", sources: [source({ url: "https://example.com/manual.pdf" })] },
      ],
    };
    const product = parseProduct(productFile({ unresolvedFacts: [conflict], facts: {} }), testCategory);
    expect(product.unresolvedFacts[0]?.candidates.map((candidate) => candidate.value)).toEqual([589.7, 640]);
    expect(issuesOf(productFile({ unresolvedFacts: [conflict] }))).toEqual(["unresolvedFacts.0.key"]);
  });

  it("rejects relations that point back to the product itself", () => {
    const relations = {
      series: "Hand",
      family: null,
      previousSlug: "example-hand-grinder",
      variantSlugs: [],
      source: source(),
    };
    expect(issuesOf(productFile({ relations }))).toEqual(["relations.previousSlug"]);
  });

  it("accepts a country code for the country of manufacture, not a country name", () => {
    const fact = (value: string) => ({ made_in: { value, unit: null, sources: [source()] } });
    expect(issuesOf(productFile({ facts: fact("DE") }))).toEqual([]);
    expect(issuesOf(productFile({ facts: fact("Germany") }))).toEqual(["facts.made_in.value"]);
    expect(issuesOf(productFile({ facts: fact("EU") }))).toEqual(["facts.made_in.value"]);
  });

  it("allows at most six product images", () => {
    const image = { path: "images/1.png", alt: "Example", source: source() };
    expect(issuesOf(productFile({ images: Array.from({ length: 6 }, () => image) }))).toEqual([]);
    expect(issuesOf(productFile({ images: Array.from({ length: 7 }, () => image) }))).toEqual(["images"]);
  });

  it("rejects unknown fields and a missing kind marker", () => {
    expect(issuesOf(productFile({ price: 199 }))).toEqual([""]);
    expect(issuesOf(productFile({ kind: "products" }))).toEqual(["kind"]);
  });
});
