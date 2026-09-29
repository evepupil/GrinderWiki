import type { CategoryDefinition, SourceEvidence } from "./types.js";

// 单元测试共用的小品类和资料样例。

export const testCategory: CategoryDefinition = {
  id: "grinders",
  schemaVersion: 1,
  name: "Coffee grinders",
  groups: [
    { key: "basic", label: "Basic" },
    { key: "burrs", label: "Burrs" },
  ],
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
    {
      key: "burr_diameter",
      label: "Burr size",
      description: "Diameter",
      group: "burrs",
      type: "number",
      unit: "mm",
      options: [],
      sortable: true,
    },
    {
      key: "weight",
      label: "Weight",
      description: "Weight",
      group: "basic",
      type: "number",
      unit: "g",
      options: [],
      sortable: true,
    },
    {
      key: "capacity",
      label: "Hopper",
      description: "Beans",
      group: "basic",
      type: "number",
      unit: "g",
      options: [],
      sortable: true,
    },
    {
      key: "release_year",
      label: "Year",
      description: "Year",
      group: "basic",
      type: "number",
      unit: "year",
      options: [],
      sortable: true,
    },
    {
      key: "scale_dosing",
      label: "Scale",
      description: "Scale",
      group: "basic",
      type: "boolean",
      unit: null,
      options: [],
      sortable: false,
    },
    {
      key: "brew_methods",
      label: "Brew",
      description: "Brew",
      group: "basic",
      type: "multiselect",
      unit: null,
      options: ["espresso", "filter"],
      sortable: false,
    },
    {
      key: "burr_material",
      label: "Material",
      description: "Material",
      group: "burrs",
      type: "text",
      unit: null,
      options: [],
      sortable: false,
    },
    {
      key: "manual_url",
      label: "Manual",
      description: "Manual",
      group: "basic",
      type: "text",
      unit: null,
      options: [],
      sortable: false,
    },
  ],
  listFields: ["burr_diameter"],
  requiredFields: ["grinder_type"],
  minimumFacts: 3,
};

export function source(overrides: Partial<SourceEvidence> = {}): SourceEvidence {
  return {
    url: "https://example.com/products/grinder",
    title: "Example grinder",
    retrievedAt: "2026-09-29",
    excerpt: "Weight: 1.3 lb",
    kind: "official",
    ...overrides,
  };
}

/** 一份合格的产品资料文件内容（原文单位还没换算）。 */
export function productFile(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    kind: "product",
    slug: "example-hand-grinder",
    brand: "Example",
    model: "Hand Grinder",
    aliases: [],
    officialUrl: "https://example.com/products/grinder",
    marketEvidence: source(),
    availability: "available",
    availabilitySource: source(),
    facts: {
      grinder_type: { value: "manual", unit: null, sources: [source()] },
      burr_diameter: { value: 48, unit: "mm", sources: [source()] },
      weight: { value: 1.3, unit: "lb", sources: [source()] },
      capacity: {
        value: { min: 1.2, max: 1.4 },
        unit: "oz",
        sources: [source({ kind: "retailer", url: "https://shop.example.net/grinder" })],
      },
    },
    unresolvedFacts: [],
    images: [{ path: "images/1.png", alt: "Example Hand Grinder", source: source() }],
    relations: null,
    ...overrides,
  };
}
