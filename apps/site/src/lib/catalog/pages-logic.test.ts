import { describe, expect, it } from "vitest";
import { brandInitials, brandSlug, brandsOf } from "./brands";
import { GLOSSARY, numericStats, optionShares, termBySlug } from "./glossary";
import { buildRankings, relatedRankings } from "./rankings";
import { choice, flag, makeProduct, num, range } from "./test-fixtures";

const electric = (slug: string, brand: string, burr: number, weight: number) =>
  makeProduct({
    slug,
    brand,
    officialUrl: `https://www.${brand.toLowerCase()}.com/${slug}`,
    specs: { grinder_type: choice("electric"), burr_diameter: num(burr), weight: num(weight) },
  });
const manual = (slug: string, weight: number) =>
  makeProduct({
    slug,
    brand: "1Zpresso",
    officialUrl: `https://1zpresso.coffee/${slug}`,
    specs: { grinder_type: choice("manual"), burr_diameter: num(48), weight: num(weight) },
  });

const products = [
  electric("duo", "Niche", 83, 5000),
  electric("encore", "Baratza", 40, 3100),
  electric("esp", "Baratza", 40, 3100),
  electric("forte", "Baratza", 54, 6000),
  manual("j", 670),
  manual("q", 480),
  manual("k", 640),
];

describe("buildRankings", () => {
  const rankings = buildRankings(products);

  it("builds an overall, electric and hand list for each ranked parameter with enough data", () => {
    expect(rankings.map((r) => r.slug)).toEqual([
      "largest-burrs",
      "largest-burrs-electric",
      "largest-burrs-hand",
      "lightest",
      "lightest-electric",
      "lightest-hand",
    ]);
  });

  it("orders by the better direction and shares ranks on ties", () => {
    const lightestElectric = rankings.find((r) => r.slug === "lightest-electric")!;
    expect(lightestElectric.entries.map((e) => [e.rank, e.product.slug])).toEqual([
      [1, "encore"],
      [1, "esp"],
      [3, "duo"],
      [4, "forte"],
    ]);
    expect(rankings.find((r) => r.slug === "largest-burrs")!.entries[0]!.product.slug).toBe("duo");
  });

  it("uses the favorable end of a range", () => {
    const withRange = [...products, makeProduct({ slug: "r", specs: { weight: range(450, 700) } })];
    expect(buildRankings(withRange).find((r) => r.slug === "lightest")!.entries[0]!.product.slug).toBe("r");
  });

  it("relates rankings of the same parameter or the same scope", () => {
    const lightestHand = rankings.find((r) => r.slug === "lightest-hand")!;
    expect(relatedRankings(lightestHand, rankings).map((r) => r.slug)).toEqual([
      "largest-burrs-hand",
      "lightest",
      "lightest-electric",
    ]);
  });
});

describe("brands", () => {
  it("groups products by brand with the official site", () => {
    const brands = brandsOf(products);
    expect(brands.map((b) => [b.name, b.slug, b.host, b.products.length])).toEqual([
      ["1Zpresso", "1zpresso", "1zpresso.coffee", 3],
      ["Baratza", "baratza", "baratza.com", 3],
      ["Niche", "niche", "niche.com", 1],
    ]);
  });

  it("takes the website, country and marks from the brand records", () => {
    const mark = { src: "/brand-marks/niche-icon.webp", width: 256, height: 256, tone: "dark" as const };
    const records = [
      { name: "Niche", website: "https://www.nichecoffee.co.uk", country: "GB", logo: null, icon: mark },
    ];
    const niche = brandsOf(products, records).find((b) => b.name === "Niche");
    expect(niche).toMatchObject({ site: "https://www.nichecoffee.co.uk", host: "nichecoffee.co.uk", country: "GB" });
    expect(niche?.icon).toEqual(mark);
    expect(brandsOf(products, records).find((b) => b.name === "Baratza")).toMatchObject({ country: null, icon: null });
  });

  it("makes readable slugs and initials", () => {
    expect(brandSlug("Café Crème & Co.")).toBe("cafe-creme-co");
    expect(brandInitials("1Zpresso")).toBe("1Z");
    expect(brandInitials("fellow")).toBe("F");
  });
});

describe("glossary", () => {
  it("has one page per parameter with a readable slug", () => {
    expect(GLOSSARY).toHaveLength(22);
    expect(termBySlug("made-in")?.key).toBe("made_in");
    expect(termBySlug("burr-size")?.key).toBe("burr_diameter");
    expect(termBySlug("grinder-type")?.guide.length).toBeGreaterThan(0);
    expect(new Set(GLOSSARY.map((t) => t.slug)).size).toBe(22);
  });

  it("summarizes numeric values with the middle half", () => {
    expect(numericStats(products, "burr_diameter")).toEqual({
      count: 7,
      min: 40,
      max: 83,
      median: 48,
      low: 44,
      high: 51,
    });
    expect(numericStats(products, "rpm")).toBeNull();
  });

  it("counts options and yes/no values", () => {
    expect(optionShares(products, "grinder_type")).toEqual([
      { value: "electric", count: 4 },
      { value: "manual", count: 3 },
    ]);
    const scaled = [makeProduct({ slug: "a", specs: { scale_dosing: flag(true) } }), makeProduct({ slug: "b" })];
    expect(optionShares(scaled, "scale_dosing")).toEqual([{ value: "yes", count: 1 }]);
  });
});
