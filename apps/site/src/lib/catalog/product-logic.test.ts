import { describe, expect, it } from "vitest";
import { bestProducts, isSameAcross, summarizeDifferences } from "./differences";
import { displayInline, displaySpec } from "./display";
import { parameterDef } from "./parameters";
import { largerThanShare, positionOf, positionSummary } from "./position";
import { productQuestions } from "./questions";
import { comparisonPartners, compareHref, popularComparisons, similarProducts, suggestionsFor } from "./similar";
import { formatCheckedDate, numberSources, sourceHost } from "./sources";
import { choice, flag, list, makeProduct, num, range } from "./test-fixtures";

const def = (key: string) => parameterDef(key)!;

describe("displaySpec", () => {
  it("formats each kind of value for the English site", () => {
    expect(displaySpec(def("weight"), num(5000))).toEqual({ text: "11 lb", metric: "5 kg" });
    expect(displaySpec(def("burr_shape"), choice("flat"))).toEqual({ text: "Flat" });
    expect(displaySpec(def("grinder_type"), choice("manual"))).toEqual({ text: "Manual" });
    expect(displaySpec(def("scale_dosing"), flag(false))).toEqual({ text: "No" });
    expect(displaySpec(def("brew_methods"), list("espresso", "French press"))).toEqual({
      text: "Espresso, French press",
    });
    expect(displaySpec(def("grind_speed"), range(1.3, 2.2))).toEqual({ text: "1.3–2.2 g/s" });
    expect(displaySpec(def("power"), num(300))).toEqual({ text: "300 W" });
  });

  it("returns null for missing values so the page shows a dash", () => {
    expect(displaySpec(def("rpm"), undefined)).toBeNull();
    expect(displayInline(def("capacity"), num(300))).toBe("10.6 oz (300 g)");
  });
});

describe("numberSources", () => {
  const product = makeProduct({
    slug: "duo",
    sources: [
      { url: "https://example.com/manual.pdf", title: "Manual", retrievedAt: "2026-09-26", kind: "official" },
      { url: "https://example.com/duo", title: "Product page", retrievedAt: "2026-09-25", kind: "official" },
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

  it("formats hosts and checked dates", () => {
    expect(sourceHost("https://www.baratza.com/en-us/product/x")).toBe("baratza.com");
    expect(formatCheckedDate("2026-09-26")).toBe("Sep 26, 2026");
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

describe("similar products and comparisons", () => {
  it("ranks the closest grinder of the same type first", () => {
    expect(similarProducts(encore, pool, 3).map((p) => p.slug)).toEqual(["encore-esp", "niche-duo", "q"]);
  });

  it("only suggests comparisons when both have enough specs", () => {
    expect(comparisonPartners(encore, pool).map((p) => p.slug)).toEqual(["encore-esp", "niche-duo"]);
    expect(comparisonPartners(q, pool)).toEqual([]);
  });

  it("builds popular pairs where each grinder appears once", () => {
    const pairs = popularComparisons(pool, 5).map(([a, b]) => `${a.slug}+${b.slug}`);
    expect(pairs).toEqual(["encore+encore-esp"]);
    expect(compareHref([encore, duo])).toBe("/compare/?items=encore,niche-duo");
  });

  it("suggests grinders close to any chosen one, excluding those already chosen", () => {
    expect(suggestionsFor([q, duo], pool, 3).map((p) => p.slug)).toEqual(["encore", "encore-esp"]);
  });
});

describe("positionOf", () => {
  it("counts how many grinders are smaller and larger", () => {
    const position = positionOf(duo, "burr_diameter", pool)!;
    expect(position).toEqual({ larger: 2, smaller: 0, total: 2 });
    expect(largerThanShare(position)).toBe(100);
    expect(positionOf(q, "burr_diameter", pool)).toBeUndefined();
  });
});

describe("positionSummary", () => {
  const heavier = { more: "Heavier than", less: "Lighter than" };
  const electric = (slug: string, weight: number) =>
    makeProduct({ slug, specs: { grinder_type: choice("electric"), weight: num(weight) } });
  const hand = (slug: string, weight: number) =>
    makeProduct({ slug, specs: { grinder_type: choice("manual"), weight: num(weight) } });
  const machines = [1000, 2000, 3000, 4000, 5000, 6000, 7000].map((w, i) => electric(`e${String(i)}`, w));
  const hands = [300, 400, 500, 600].map((w, i) => hand(`h${String(i)}`, w));
  const all = [...machines, ...hands];

  it("compares only with the same kind of grinder and says how many it beats", () => {
    expect(positionSummary(machines[6]!, "weight", heavier, all)).toEqual({
      fraction: 1,
      text: "Heavier than every other electric grinder",
    });
    expect(positionSummary(machines[5]!, "weight", heavier, all)?.text).toBe("Heavier than 83% of electric grinders");
    expect(positionSummary(machines[1]!, "weight", heavier, all)?.text).toBe("Lighter than 83% of electric grinders");
    expect(positionSummary(machines[3]!, "weight", heavier, all)).toEqual({
      fraction: 0.5,
      text: "About average for electric grinders",
    });
  });

  it("stays quiet when fewer than five of the same kind have the value", () => {
    expect(positionSummary(hands[0]!, "weight", heavier, all)).toBeUndefined();
  });
});

describe("comparison rules", () => {
  it("marks the better value only when the parameter has a direction and values differ", () => {
    expect([...bestProducts([encore, duo], def("burr_diameter"))]).toEqual(["niche-duo"]);
    expect([...bestProducts([encore, duo], def("weight"))]).toEqual(["encore"]);
    expect(bestProducts([encore, duo], def("power")).size).toBe(0);
    expect(bestProducts([encore, esp], def("burr_diameter")).size).toBe(0);
    expect(bestProducts([encore, q], def("burr_diameter")).size).toBe(0);
  });

  it("detects rows that are identical across products", () => {
    expect(isSameAcross([encore, esp], "burr_diameter")).toBe(true);
    expect(isSameAcross([encore, esp], "grind_speed")).toBe(false);
    expect(isSameAcross([encore, esp], "handle")).toBe(true);
  });

  it("writes the main differences between two grinders", () => {
    expect(summarizeDifferences([encore, duo])).toEqual([
      "Baratza Encore uses conical burrs; Niche Duo uses flat burrs.",
      "Baratza Encore is stepped; Niche Duo is stepless.",
      "Niche Duo has larger burrs: 83 mm vs 40 mm.",
      "Baratza Encore is lighter: 6.8 lb (3.1 kg) vs 11 lb (5 kg).",
    ]);
  });

  it("names the leader when comparing more than two", () => {
    expect(summarizeDifferences([encore, duo, q])).toEqual([
      "Only 1Zpresso Q is a hand grinder.",
      "Only Niche Duo uses flat burrs.",
      "Largest burrs: Niche Duo (83 mm).",
      "Lightest: 1Zpresso Q (1.1 lb (480 g)).",
    ]);
  });
});

describe("productQuestions", () => {
  it("answers only from data that exists", () => {
    const answers = productQuestions(encore);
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
    expect(productQuestions(duo)[0]!.question).toBe("What burrs does the Niche Duo use?");
    expect(productQuestions(duo).find((a) => a.keys.includes("scale_dosing"))!.answer).toBe(
      "Yes. It can dose by weight.",
    );
  });
});
