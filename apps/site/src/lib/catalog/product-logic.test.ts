import { describe, expect, it } from "vitest";
import { testI18n, testSite as site } from "@/lib/site/test-site";
import { bestProducts, isSameAcross, summarizeDifferences } from "./differences";
import { displayInline, displaySpec } from "./display";
import { largerThanShare, positionOf, positionSummary } from "./position";
import { productQuestions } from "./questions";
import { comparisonPartners, compareHref, popularComparisons, similarProducts, suggestionsFor } from "./similar";
import { numberSources, sourceHost, sourceMeta } from "./sources";
import { factLine, highlightsOf, productSubtitle, summaryLine } from "./summary";
import { choice, flag, list, makeProduct, num, range } from "./test-fixtures";

const en = testI18n();
const de = testI18n("de");

describe("displaySpec", () => {
  it("formats each kind of value for the English site with US units first", () => {
    expect(displaySpec(en, "weight", num(5000))).toEqual({ text: "11 lb", metric: "5 kg" });
    expect(displaySpec(en, "burr_shape", choice("flat"))).toEqual({ text: "Flat" });
    expect(displaySpec(en, "grinder_type", choice("manual"))).toEqual({ text: "Manual" });
    expect(displaySpec(en, "scale_dosing", flag(false))).toEqual({ text: "No" });
    expect(displaySpec(en, "brew_methods", list("espresso", "French press"))).toEqual({
      text: "Espresso, French press",
    });
    expect(displaySpec(en, "grind_speed", range(1.3, 2.2))).toEqual({ text: "1.3–2.2 g/s" });
    expect(displaySpec(en, "power", num(1450))).toEqual({ text: "1,450 W" });
    expect(displaySpec(en, "release_year", num(2021))).toEqual({ text: "2021" });
    expect(displaySpec(en, "made_in", { kind: "text", value: "IT" })).toEqual({ text: "Italy" });
  });

  it("shows metric only, with the language's number format, on metric sites", () => {
    expect(displaySpec(de, "weight", num(5000))).toEqual({ text: "5 kg" });
    expect(displaySpec(de, "weight", num(480))).toEqual({ text: "480 g" });
    expect(displaySpec(de, "capacity", range(35, 40))).toEqual({ text: "35–40 g" });
    expect(displaySpec(de, "height", num(340))).toEqual({ text: "340 mm" });
    expect(displaySpec(de, "grind_speed", range(1.3, 2.2))).toEqual({ text: "1,3–2,2 g/s" });
    expect(displaySpec(de, "power", num(1450))).toEqual({ text: "1.450 W" });
  });

  it("keeps burrs in millimetres and switches to ounces below one pound", () => {
    expect(displaySpec(en, "burr_diameter", range(38, 40))).toEqual({ text: "38–40 mm" });
    expect(displaySpec(en, "weight", num(400))).toEqual({ text: "14.1 oz", metric: "400 g" });
    expect(displaySpec(en, "capacity", range(35, 40))).toEqual({ text: "1.2–1.4 oz", metric: "35–40 g" });
    expect(displaySpec(en, "height", num(340))).toEqual({ text: "13.4 in", metric: "340 mm" });
  });

  it("returns null for missing values so the page shows a dash", () => {
    expect(displaySpec(en, "rpm", undefined)).toBeNull();
    expect(displayInline(en, "capacity", num(300))).toBe("10.6 oz (300 g)");
  });
});

describe("numberSources", () => {
  const product = makeProduct({
    slug: "duo",
    sources: [
      { url: "https://example.com/manual.pdf", title: "Manual", retrievedAt: "2026-09-26", kind: "official" },
      { url: "https://www.example.com/duo", title: "Product page", retrievedAt: "2026-09-25", kind: "retailer" },
    ],
    citations: {
      grinder_type: [{ source: 0, quote: "Electric grinder" }],
      burr_diameter: [{ source: 1, quote: "83mm flat burrs" }],
      weight: [{ source: 1, quote: "Weight: 5kg" }],
      manual_url: [{ source: 0, quote: "PDF" }],
    },
  });

  it("numbers sources in the order they first appear on the page", () => {
    const numbering = numberSources(product, ["burr_diameter", "weight", "grinder_type"]);
    expect(numbering.sources.map((s) => [s.number, s.title])).toEqual([
      [1, "Product page"],
      [2, "Manual"],
    ]);
    expect(numbering.marksFor("weight")).toEqual([{ number: 1, quote: "Weight: 5kg" }]);
    expect(numbering.marksFor("grinder_type")).toEqual([{ number: 2, quote: "Electric grinder" }]);
    expect(numbering.marksFor("rpm")).toEqual([]);
  });

  it("still lists sources used only by parameters not shown", () => {
    expect(numberSources(product, ["weight"]).sources.map((s) => s.number)).toEqual([1, 2]);
  });

  it("formats hosts, source kinds and checked dates per language", () => {
    expect(sourceHost("https://www.baratza.com/en-us/product/x")).toBe("baratza.com");
    expect(sourceMeta(en, product.sources[1]!)).toBe("example.com · Retailer · Checked Sep 25, 2026");
    expect(sourceMeta(de, product.sources[0]!)).toBe("example.com · Checked 26. Sept. 2026");
    const review = { ...product.sources[1]!, url: "https://review.example.org/x", kind: "review" as const };
    expect(sourceMeta(en, review)).toBe("review.example.org · Review · Checked Sep 25, 2026");
  });
});

const encore = makeProduct({
  slug: "encore",
  brand: "Baratza",
  model: "Encore",
  specs: {
    grinder_type: choice("electric"),
    burr_shape: choice("conical"),
    burr_diameter: num(40),
    weight: num(3100),
    adjustment: choice("stepped"),
    capacity: num(300),
    settings: { kind: "text", value: "40 settings" },
    power: num(70),
    rpm: num(450),
  },
});
const esp = makeProduct({
  slug: "encore-esp",
  brand: "Baratza",
  model: "Encore ESP",
  specs: { ...encore.specs, grind_speed: range(1.3, 2.2) },
});
const duo = makeProduct({
  slug: "niche-duo",
  brand: "Niche",
  model: "Niche Duo",
  specs: {
    grinder_type: choice("electric"),
    burr_shape: choice("flat"),
    burr_diameter: num(83),
    weight: num(5000),
    adjustment: choice("stepless"),
    scale_dosing: flag(true),
    power: num(300),
    rpm: num(500),
    body_material: { kind: "text", value: "Aluminum" },
  },
});
const q = makeProduct({
  slug: "q",
  brand: "1Zpresso",
  model: "Q",
  specs: { grinder_type: choice("manual"), burr_shape: choice("conical"), weight: num(480) },
});
const pool = [encore, esp, duo, q];

describe("phrases built from specs", () => {
  it("writes the subtitle and the key facts line from the site's phrases", () => {
    expect(productSubtitle(en, duo)).toBe("Electric grinder with flat burrs");
    expect(productSubtitle(en, makeProduct({ slug: "x" }))).toBe("Coffee grinder");
    expect(summaryLine(en, duo)).toBe("83 mm burrs · Stepless · 11 lb (5 kg)");
    expect(summaryLine(de, duo)).toBe("83 mm burrs · Stepless · 5 kg");
  });

  it("writes card and ranking lines, skipping values that are missing", () => {
    expect(factLine(en, encore, ["@brand", "grinder_type"], "card", "short")).toBe("Baratza · Electric");
    expect(factLine(en, encore, ["burr_shape", "adjustment"], "card", "short")).toBe("Conical burrs · Stepped");
    expect(factLine(en, q, ["burr_shape", "adjustment"], "card", "short")).toBe("Conical burrs");
    expect(factLine(en, duo, ["burr_diameter", "weight"], "rankingFacts", "short")).toBe("83 mm flat burrs · 11 lb");
  });

  it("lists highlights only for data that exists", () => {
    const highlights = highlightsOf(en, encore, pool);
    expect(highlights.map((h) => [h.id, h.icon, h.title, h.text])).toEqual([
      ["burrs", "cone", "40 mm conical burrs", "Burr size from the manufacturer."],
      ["adjustment-stepped", "list-ordered", "Stepped adjustment", "40 settings."],
    ]);
    expect(highlightsOf(en, duo, pool).map((h) => h.id)).toEqual(["burrs", "adjustment-stepless", "scale"]);
    expect(highlightsOf(en, q, pool).map((h) => [h.id, h.text])).toEqual([["portable", "Weighs 1.1 lb (480 g)."]]);
  });
});

describe("similar products and comparisons", () => {
  it("ranks the closest product of the same type first", () => {
    expect(similarProducts(site, encore, pool, 3).map((p) => p.slug)).toEqual(["encore-esp", "niche-duo", "q"]);
  });

  it("only suggests comparisons when both have enough specs", () => {
    expect(comparisonPartners(site, encore, pool).map((p) => p.slug)).toEqual(["encore-esp", "niche-duo"]);
    expect(comparisonPartners(site, q, pool)).toEqual([]);
  });

  it("builds popular pairs where each product appears once", () => {
    const pairs = popularComparisons(site, pool, 5).map(([a, b]) => `${a.slug}+${b.slug}`);
    expect(pairs).toEqual(["encore+encore-esp"]);
    expect(compareHref(en, [encore, duo])).toBe("/compare/?items=encore,niche-duo");
    expect(compareHref(de, [encore])).toBe("/de/compare/?items=encore");
  });

  it("suggests products close to any chosen one, excluding those already chosen", () => {
    expect(suggestionsFor(site, [q, duo], pool, 3).map((p) => p.slug)).toEqual(["encore", "encore-esp"]);
  });
});

describe("positionOf", () => {
  it("counts how many products are smaller and larger", () => {
    const position = positionOf(duo, "burr_diameter", pool)!;
    expect(position).toEqual({ larger: 2, smaller: 0, total: 2 });
    expect(largerThanShare(position)).toBe(100);
    expect(positionOf(q, "burr_diameter", pool)).toBeUndefined();
  });
});

describe("positionSummary", () => {
  const electric = (slug: string, weight: number) =>
    makeProduct({ slug, specs: { grinder_type: choice("electric"), weight: num(weight) } });
  const hand = (slug: string, weight: number) =>
    makeProduct({ slug, specs: { grinder_type: choice("manual"), weight: num(weight) } });
  const machines = [1000, 2000, 3000, 4000, 5000, 6000, 7000].map((w, i) => electric(`e${String(i)}`, w));
  const hands = [300, 400, 500, 600].map((w, i) => hand(`h${String(i)}`, w));
  const all = [...machines, ...hands];

  it("compares only with the same kind of product and says how many it beats", () => {
    expect(positionSummary(en, machines[6]!, "weight", all)).toEqual({
      fraction: 1,
      text: "Heavier than every other electric grinder",
    });
    expect(positionSummary(en, machines[5]!, "weight", all)?.text).toBe("Heavier than 83% of electric grinders");
    expect(positionSummary(en, machines[1]!, "weight", all)?.text).toBe("Lighter than 83% of electric grinders");
    expect(positionSummary(en, machines[3]!, "weight", all)).toEqual({
      fraction: 0.5,
      text: "About average for electric grinders",
    });
  });

  it("stays quiet when fewer than five of the same kind have the value", () => {
    expect(positionSummary(en, hands[0]!, "weight", all)).toBeUndefined();
  });
});

describe("comparison rules", () => {
  it("marks the better value only when the parameter has a direction and values differ", () => {
    expect([...bestProducts(site, [encore, duo], "burr_diameter")]).toEqual(["niche-duo"]);
    expect([...bestProducts(site, [encore, duo], "weight")]).toEqual(["encore"]);
    expect(bestProducts(site, [encore, duo], "power").size).toBe(0);
    expect(bestProducts(site, [encore, esp], "burr_diameter").size).toBe(0);
    expect(bestProducts(site, [encore, q], "burr_diameter").size).toBe(0);
  });

  it("detects rows that are identical across products", () => {
    expect(isSameAcross([encore, esp], "burr_diameter")).toBe(true);
    expect(isSameAcross([encore, esp], "grind_speed")).toBe(false);
    expect(isSameAcross([encore, esp], "handle")).toBe(true);
  });

  it("writes the main differences between two products", () => {
    expect(summarizeDifferences(en, [encore, duo])).toEqual([
      "Baratza Encore uses conical burrs; Niche Duo uses flat burrs.",
      "Baratza Encore is stepped; Niche Duo is stepless.",
      "Niche Duo has larger burrs: 83 mm vs 40 mm.",
      "Baratza Encore is lighter: 6.8 lb (3.1 kg) vs 11 lb (5 kg).",
    ]);
  });

  it("names the leader when comparing more than two", () => {
    expect(summarizeDifferences(en, [encore, duo, q])).toEqual([
      "Only 1Zpresso Q is a hand grinder.",
      "Only Niche Duo uses flat burrs.",
      "Largest burrs: Niche Duo (83 mm).",
      "Lightest: 1Zpresso Q (1.1 lb (480 g)).",
    ]);
  });
});

describe("productQuestions", () => {
  it("answers only from data that exists", () => {
    const answers = productQuestions(en, encore);
    expect(answers.map((a) => a.question)).toEqual([
      "What burrs does the Baratza Encore use?",
      "Is the Baratza Encore stepless?",
      "How much does the Baratza Encore weigh?",
      "How many beans does the Baratza Encore hold?",
    ]);
    expect(answers[0]!.answer).toBe("40 mm conical burrs.");
    expect(answers[1]).toEqual({
      question: "Is the Baratza Encore stepless?",
      answer: "No. It has stepped settings: 40 settings.",
      keys: ["adjustment", "settings"],
    });
  });

  it("uses the model name alone when it already contains the brand", () => {
    expect(productQuestions(en, duo)[0]!.question).toBe("What burrs does the Niche Duo use?");
    expect(productQuestions(en, duo).find((a) => a.keys.includes("scale_dosing"))!.answer).toBe(
      "Yes. It can dose by weight.",
    );
    expect(productQuestions(en, q)[0]!.answer).toBe("Conical burrs.");
  });
});
