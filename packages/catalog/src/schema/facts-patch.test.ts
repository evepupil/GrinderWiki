import { describe, expect, it } from "vitest";
import { InputError } from "../issues.js";
import { source, testCategory } from "../test-fixtures.js";
import { parseFactsPatch } from "./facts-patch.js";

const patchFile = (products: unknown) => ({ kind: "facts", products });

function issuePaths(input: unknown): string[] {
  try {
    parseFactsPatch(input, testCategory);
  } catch (error) {
    if (error instanceof InputError) return error.issues.map((issue) => issue.path);
    throw error;
  }
  return [];
}

describe("parseFactsPatch", () => {
  it("converts original units to the category's storage units, like a product file", () => {
    const patches = parseFactsPatch(
      patchFile([
        {
          slug: "example-hand-grinder",
          facts: {
            weight: { value: 1.3, unit: "lb", sources: [source()] },
            brew_methods: { value: ["espresso"], unit: null, sources: [source()] },
          },
        },
      ]),
      testCategory,
    );
    expect(patches).toHaveLength(1);
    expect(patches[0]?.slug).toBe("example-hand-grinder");
    expect(patches[0]?.facts["weight"]?.value).toBe(589.7);
    expect(patches[0]?.facts["weight"]?.unit).toBe("g");
    expect(patches[0]?.facts["brew_methods"]?.value).toEqual(["espresso"]);
  });

  it("lists every problem of the values with the field it is in", () => {
    const paths = issuePaths(
      patchFile([
        {
          slug: "example-hand-grinder",
          facts: {
            unknown_param: { value: 1, unit: null, sources: [source()] },
            weight: { value: 1.3, unit: "kg-ish", sources: [source()] },
            grinder_type: { value: "robotic", unit: null, sources: [source()] },
          },
        },
      ]),
    );
    expect(paths).toEqual(
      expect.arrayContaining([
        "products.0.facts.unknown_param",
        "products.0.facts.weight.unit",
        "products.0.facts.grinder_type.value",
      ]),
    );
  });

  it("takes review-site sources only when the category allows them", () => {
    const facts = { weight: { value: 512, unit: "g", sources: [source({ kind: "review" })] } };
    const input = patchFile([{ slug: "example-hand-grinder", facts }]);
    expect(issuePaths(input)).toEqual(["products.0.facts.weight.sources.0.kind"]);
    const reviews = { ...testCategory, sourceKinds: ["official", "review"] as const };
    expect(parseFactsPatch(input, reviews)[0]?.facts["weight"]?.sources[0]?.kind).toBe("review");
  });

  it("asks for a source on every value", () => {
    const paths = issuePaths(
      patchFile([{ slug: "example-hand-grinder", facts: { weight: { value: 100, unit: "g", sources: [] } } }]),
    );
    expect(paths).toEqual(["products.0.facts.weight.sources"]);
  });

  it("rejects a repeated product, a product without facts and a wrong kind", () => {
    const fact = { weight: { value: 100, unit: "g", sources: [source()] } };
    expect(
      issuePaths(
        patchFile([
          { slug: "a", facts: fact },
          { slug: "a", facts: fact },
        ]),
      ),
    ).toContain("products.1.slug");
    expect(issuePaths(patchFile([{ slug: "a", facts: {} }]))).toContain("products.0.facts");
    expect(issuePaths({ kind: "product", products: [] })).not.toEqual([]);
  });
});
