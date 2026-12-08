import { describe, expect, it } from "vitest";
import { makeProduct, num, choice, list, flag } from "@/lib/catalog/test-fixtures";
import { lookupText } from "@/lib/i18n/messages";
import { createSiteModel, matchesCondition } from "./model";
import { missingMessages } from "./required-messages";
import { siteBundleSchema, type MessageTree } from "./schema";
import { testSite as site, testSiteMessages, testSpec } from "./test-site";

describe("site model", () => {
  it("derives how each parameter is shown from its type and unit", () => {
    expect(site.paramByKey.get("weight")?.display).toBe("mass");
    expect(site.paramByKey.get("height")?.display).toBe("length");
    expect(site.paramByKey.get("burr_diameter")?.display).toBe("millimeters");
    expect(site.paramByKey.get("release_year")?.display).toBe("year");
    expect(site.paramByKey.get("made_in")?.display).toBe("country");
    expect(site.params.map((def) => def.key)).not.toContain("manual_url");
  });

  it("shows dollar and yen parameters as prices and rejects a price stored in another unit", () => {
    const parameters = [
      ...testSpec.parameters,
      { key: "list_price", type: "number" as const, unit: "JPY", options: [] },
    ];
    expect(createSiteModel({ ...testSpec, parameters }).paramByKey.get("list_price")?.display).toBe("currency");
    const display = {
      ...testSpec.display,
      parameters: { ...testSpec.display.parameters, weight: { display: "currency" as const } },
    };
    expect(() => createSiteModel({ ...testSpec, display })).toThrow(
      "parameters.weight：按标价显示的参数，存储单位要是 USD 或 JPY",
    );
  });

  it("lists every broken reference in the display config at once", () => {
    const display = {
      ...testSpec.display,
      summaryLine: ["burr_diameter", "colour"],
      home: { sections: [{ scene: "space", sort: "burr-desc" }] },
      superlatives: ["handle"],
    };
    expect(() => createSiteModel({ ...testSpec, display })).toThrow(
      [
        "home.sections：没有场景「space」",
        "summaryLine：没有参数「colour」",
        "superlatives：「handle」不是数值参数",
      ].join("\n- "),
    );
  });

  it("checks conditions: options, list members, yes/no and the upper end of numbers", () => {
    const grinder = makeProduct({
      slug: "g",
      specs: {
        grinder_type: choice("manual"),
        brew_methods: list("espresso"),
        scale_dosing: flag(true),
        weight: num(640),
      },
    });
    expect(matchesCondition(site, grinder, { grinder_type: "manual", weight: { atMost: 800 } })).toBe(true);
    expect(matchesCondition(site, grinder, { brew_methods: "espresso", scale_dosing: true })).toBe(true);
    expect(matchesCondition(site, grinder, { brew_methods: "filter" })).toBe(false);
    expect(matchesCondition(site, grinder, { burr_diameter: { atLeast: 60 } })).toBe(false);
  });
});

describe("required messages", () => {
  const has = (messages: MessageTree) => (path: readonly string[]) => lookupText(messages, path) !== undefined;

  it("finds nothing missing in a complete site pack", () => {
    expect(missingMessages(site, has(testSiteMessages))).toEqual([]);
  });

  it("names each missing sentence the display config needs", () => {
    const broken = structuredClone(testSiteMessages) as {
      params: Record<string, Record<string, unknown>>;
      scenes: Record<string, unknown>;
    };
    delete broken.params.weight!.best;
    delete broken.scenes.portable;
    expect(missingMessages(site, has(broken as unknown as MessageTree))).toEqual([
      "params.weight.best",
      "scenes.portable.label",
      "scenes.portable.title",
      "scenes.portable.results",
    ]);
  });
});

describe("site bundle format", () => {
  it("accepts the bundle the export command writes", () => {
    const bundle = {
      formatVersion: 1,
      site: testSpec.site,
      parameters: testSpec.parameters,
      display: testSpec.display,
      messages: { en: testSiteMessages },
      icons: testSpec.icons,
    };
    expect(siteBundleSchema.safeParse(bundle).success).toBe(true);
    expect(siteBundleSchema.safeParse({ ...bundle, formatVersion: 2 }).success).toBe(false);
    const typo = { ...bundle, display: { ...testSpec.display, cards: {} } };
    expect(siteBundleSchema.safeParse(typo).success).toBe(false);
  });
});
