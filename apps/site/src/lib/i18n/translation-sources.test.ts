import { describe, expect, it } from "vitest";
import type { MessageTree } from "@/lib/site/schema";
import { baselineSources, checkSources, fingerprint, recordSources } from "./translation-sources";

const source: MessageTree = {
  nav: { brands: "Brands", home: "{site} home" },
  guide: ["One.", "Two."],
  params: { grind: { options: { "0.5-2": "Fine" } } },
  units: { mm: "mm" },
  countries: { inSentence: { US: "the United States" } },
};

const translated: MessageTree = {
  nav: { brands: "Marken", home: "{site} Startseite" },
  guide: ["Eins.", "Zwei."],
  params: { grind: { options: { "0.5-2": "Fein" } } },
  units: { mm: "mm" },
};

const everyPath = [["nav", "brands"], ["nav", "home"], ["guide"], ["params", "grind", "options", "0.5-2"]];

describe("fingerprint", () => {
  it("stays the same for the same text and changes when one word of the original changes", () => {
    expect(fingerprint("Brands")).toBe(fingerprint("Brands"));
    expect(fingerprint("Brands")).not.toBe(fingerprint("Brand"));
    expect(fingerprint(["One.", "Two."])).not.toBe(fingerprint(["One.", "Three."]));
    expect(fingerprint("One.")).not.toBe(fingerprint(["One."]));
  });
});

describe("recordSources", () => {
  it("records the given places in the order of the original and leaves free-form groups out", () => {
    const ledger = recordSources(source, {}, [...everyPath, ["units", "mm"], ["countries", "inSentence", "US"]]);
    expect(JSON.stringify(ledger)).toBe(
      JSON.stringify({
        nav: { brands: fingerprint("Brands"), home: fingerprint("{site} home") },
        guide: fingerprint(["One.", "Two."]),
        params: { grind: { options: { "0.5-2": fingerprint("Fine") } } },
      }),
    );
  });

  it("keeps earlier records, refreshes the places it is asked about and drops places the original no longer has", () => {
    const earlier: MessageTree = { nav: { brands: "old", home: "old", gone: "old" }, removed: { text: "old" } };
    const ledger = recordSources(source, earlier, [["nav", "home"]]);
    expect(ledger).toEqual({ nav: { brands: "old", home: fingerprint("{site} home") } });
  });

  it("skips places the original does not have, such as a site rewriting a template sentence", () => {
    expect(recordSources(source, {}, [["footer", "note"]])).toEqual({});
  });
});

describe("checkSources", () => {
  const ledger = recordSources(source, {}, everyPath);

  it("finds nothing when the translation was made from the current original", () => {
    expect(checkSources(source, translated, ledger)).toEqual({ stale: [], unrecorded: [] });
  });

  it("calls a translation stale when the original changed after it was made", () => {
    const edited: MessageTree = { ...source, nav: { brands: "Brands", home: "{site} homepage" }, guide: ["One."] };
    const report = checkSources(edited, translated, ledger);
    expect(report.stale).toEqual([["nav", "home"], ["guide"]]);
    expect(report.unrecorded).toEqual([]);
  });

  it("does not call a sentence stale when it was never translated", () => {
    const edited: MessageTree = { ...source, nav: { brands: "Brands", home: "{site} homepage" } };
    const report = checkSources(edited, { nav: { brands: "Marken" } }, ledger);
    expect(report.stale).toEqual([]);
  });

  it("only points out translations without a record, it does not call them stale", () => {
    const report = checkSources(source, translated, { nav: { brands: fingerprint("Brands") } });
    expect(report.stale).toEqual([]);
    expect(report.unrecorded).toEqual([["nav", "home"], ["guide"], ["params", "grind", "options", "0.5-2"]]);
  });

  it("does not compare the groups each language writes on its own", () => {
    const report = checkSources(source, { ...translated, units: { mm: "mm", rpm: "U/min" } }, ledger);
    expect(report).toEqual({ stale: [], unrecorded: [] });
  });
});

describe("baselineSources", () => {
  it("records every place that has a translation, and only those", () => {
    const ledger = baselineSources(source, { nav: { brands: "Marken" }, guide: ["Eins.", "Zwei."] }, {});
    expect(ledger).toEqual({ nav: { brands: fingerprint("Brands") }, guide: fingerprint(["One.", "Two."]) });
  });

  it("with a prefix records just that place and does not bless other stale sentences", () => {
    const stale: MessageTree = { nav: { brands: "old", home: "old" } };
    const ledger = baselineSources(source, translated, stale, "nav.home");
    expect(ledger["nav"]).toEqual({ brands: "old", home: fingerprint("{site} home") });
    const group = baselineSources(source, translated, {}, "nav");
    expect(group["nav"]).toEqual({ brands: fingerprint("Brands"), home: fingerprint("{site} home") });
    expect(group["guide"]).toBeUndefined();
  });

  it("does not treat a longer name as inside the prefix", () => {
    const wide: MessageTree = { nav: { home: "Home", homepage: "Homepage" } };
    const ledger = baselineSources(wide, { nav: { home: "x", homepage: "y" } }, {}, "nav.home");
    expect(ledger).toEqual({ nav: { home: fingerprint("Home") } });
  });
});
