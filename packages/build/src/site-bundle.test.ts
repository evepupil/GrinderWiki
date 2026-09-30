import { describe, expect, it } from "vitest";
import type { CategoryDefinition, SiteConfig } from "@wiki-forge/catalog";
import { buildSiteBundle, SITE_BUNDLE_FORMAT } from "./site-bundle.js";

const site: SiteConfig = {
  id: "grinders",
  name: "Grinder Index",
  origin: null,
  contactEmail: null,
  accentColor: "#D62F45",
  accentColorDark: "#F0566A",
  adsEnabled: false,
  defaultLocale: "en",
  locales: [
    { code: "en", tag: "en-US", label: "English (US)", units: "us" },
    { code: "de", tag: "de-DE", label: "Deutsch", units: "metric" },
  ],
};

const category: CategoryDefinition = {
  id: "grinders",
  schemaVersion: 1,
  name: "Coffee grinders",
  groups: [{ key: "basic", label: "Basic" }],
  parameters: [
    {
      key: "made_in",
      label: "Made in",
      description: "Country",
      group: "basic",
      type: "text",
      unit: null,
      options: [],
      sortable: false,
      format: "country",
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
      preferredDirection: "lower",
    },
  ],
  listFields: ["weight"],
  requiredFields: [],
  minimumFacts: 1,
  scenarios: [],
};

const input = {
  site,
  category,
  display: { specGroups: [] },
  messages: { en: { noun: { one: "grinder" } } },
  icons: { mark: "<svg></svg>", headline: null },
};

describe("buildSiteBundle", () => {
  it("keeps only what the website needs from the category definition", () => {
    const bundle = buildSiteBundle(input);
    expect(bundle.formatVersion).toBe(SITE_BUNDLE_FORMAT);
    expect(bundle.parameters).toEqual([
      { key: "made_in", type: "text", unit: null, options: [], format: "country" },
      { key: "weight", type: "number", unit: "g", options: [] },
    ]);
    expect(bundle.messages).toEqual(input.messages);
  });

  it("needs the default language's text and refuses languages the site has not turned on", () => {
    expect(() => buildSiteBundle({ ...input, messages: { de: {} } })).toThrow("locales/en.json");
    expect(() => buildSiteBundle({ ...input, messages: { en: {}, fr: {} } })).toThrow("fr");
  });
});
