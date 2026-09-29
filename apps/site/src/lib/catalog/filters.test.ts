import { describe, expect, it } from "vitest";
import {
  activeFilterCount,
  countOptions,
  EMPTY_FILTERS,
  histogram,
  matchesFilters,
  numericBounds,
  parseFilters,
  writeFilters,
  type FilterState,
} from "./filters";
import { choice, flag, makeProduct, num, range } from "./test-fixtures";

const encore = makeProduct({
  slug: "encore",
  brand: "Baratza",
  brandCountry: "US",
  specs: { grinder_type: choice("electric"), burr_shape: choice("conical"), burr_diameter: num(40), weight: num(3100) },
});
const duo = makeProduct({
  slug: "duo",
  brand: "Niche",
  brandCountry: "GB",
  specs: {
    grinder_type: choice("electric"),
    burr_shape: choice("flat"),
    burr_diameter: num(83),
    weight: num(5000),
    scale_dosing: flag(false),
  },
});
const q = makeProduct({
  slug: "q",
  brand: "1Zpresso",
  brandCountry: "TW",
  specs: { grinder_type: choice("manual"), burr_shape: choice("conical"), weight: range(480, 520) },
});
const forteBg = makeProduct({
  slug: "forte-bg",
  brand: "Baratza",
  availability: "unknown",
  specs: { grinder_type: choice("electric"), burr_diameter: num(54), scale_dosing: flag(true) },
});
const all = [encore, duo, q, forteBg];

const with_ = (patch: Partial<FilterState>): FilterState => ({ ...EMPTY_FILTERS, ...patch });

describe("matchesFilters", () => {
  it("shows only products on sale by default", () => {
    expect(all.filter((p) => matchesFilters(p, EMPTY_FILTERS)).map((p) => p.slug)).toEqual(["encore", "duo", "q"]);
    expect(all.filter((p) => matchesFilters(p, with_({ includeUnavailable: true })))).toHaveLength(4);
  });

  it("combines brand, type and shape conditions", () => {
    const filters = with_({ brands: ["Baratza", "1Zpresso"], shape: "conical" });
    expect(all.filter((p) => matchesFilters(p, filters)).map((p) => p.slug)).toEqual(["encore", "q"]);
    expect(all.filter((p) => matchesFilters(p, with_({ type: "manual" }))).map((p) => p.slug)).toEqual(["q"]);
  });

  it("matches the brand's country and leaves out brands without one", () => {
    const nowhere = makeProduct({ slug: "nowhere" });
    const filters = with_({ countries: ["US", "TW"] });
    expect([...all, nowhere].filter((p) => matchesFilters(p, filters)).map((p) => p.slug)).toEqual(["encore", "q"]);
  });

  it("matches numeric ranges by overlap and never guesses missing values", () => {
    expect(matchesFilters(q, with_({ weight: { min: 500, max: 600 } }))).toBe(true);
    expect(matchesFilters(q, with_({ weight: { min: 530, max: 600 } }))).toBe(false);
    expect(matchesFilters(q, with_({ burr: { min: 0, max: 100 } }))).toBe(false);
  });

  it("requires an explicit yes for the built-in scale feature", () => {
    const filters = with_({ scale: true, includeUnavailable: true });
    expect(all.filter((p) => matchesFilters(p, filters)).map((p) => p.slug)).toEqual(["forte-bg"]);
  });
});

describe("countOptions", () => {
  it("counts each option as if only that facet changed", () => {
    const filters = with_({ type: "electric", brands: ["Baratza", "Niche", "1Zpresso"] });
    const counts = countOptions(all, filters, "type", ["electric", "manual"]);
    expect(Object.fromEntries(counts)).toEqual({ electric: 2, manual: 1 });
  });

  it("applies the other facets when counting brands", () => {
    const counts = countOptions(all, with_({ shape: "flat" }), "brands", ["Baratza", "Niche", "1Zpresso"]);
    expect(Object.fromEntries(counts)).toEqual({ Baratza: 0, Niche: 1, "1Zpresso": 0 });
  });

  it("counts countries under the other chosen conditions", () => {
    const counts = countOptions(all, with_({ type: "electric" }), "countries", ["GB", "TW", "US"]);
    expect(Object.fromEntries(counts)).toEqual({ GB: 1, TW: 0, US: 1 });
  });
});

describe("activeFilterCount", () => {
  it("counts each chosen brand and each other condition once", () => {
    expect(activeFilterCount(EMPTY_FILTERS)).toBe(0);
    expect(activeFilterCount(with_({ brands: ["A", "B"], shape: "flat", burr: { min: 1, max: 2 }, scale: true }))).toBe(
      5,
    );
    expect(activeFilterCount(with_({ countries: ["IT", "DE"] }))).toBe(2);
  });
});

describe("numericBounds and histogram", () => {
  it("spans every value including range ends", () => {
    expect(numericBounds(all, "weight")).toEqual({ min: 480, max: 5000 });
    expect(numericBounds(all, "rpm")).toBeNull();
  });

  it("puts each product into the bucket of its midpoint", () => {
    expect(histogram(all, "burr_diameter", { min: 40, max: 84 }, 4)).toEqual([1, 1, 0, 1]);
  });
});

describe("URL round trip", () => {
  const brands = ["Baratza", "Niche", "1Zpresso"];

  it("writes and reads back the same conditions", () => {
    const filters = with_({
      brands: ["Niche", "Baratza"],
      type: "electric",
      burr: { min: 48, max: 64 },
      weight: { min: 500, max: 2000 },
      includeUnavailable: true,
    });
    const params = new URLSearchParams("c=electric");
    writeFilters(filters, params);
    expect(params.get("c")).toBe("electric");
    expect(parseFilters(params, brands)).toEqual(filters);
  });

  it("reads countries case-insensitively and keeps only known ones", () => {
    const filters = with_({ countries: ["IT", "US"] });
    const params = new URLSearchParams();
    writeFilters(filters, params);
    expect(params.get("country")).toBe("IT,US");
    expect(parseFilters(new URLSearchParams("country=it,us,XX,it"), brands, ["IT", "US"])).toEqual(filters);
  });

  it("ignores values outside the whitelist and malformed ranges", () => {
    const params = new URLSearchParams("brand=Niche,Evil,Niche&type=robot&shape=flat&burr=64-48&weight=abc&scale=yes");
    expect(parseFilters(params, brands)).toEqual(with_({ brands: ["Niche"], shape: "flat" }));
  });

  it("removes keys for cleared conditions", () => {
    const params = new URLSearchParams("brand=Niche&shape=flat&availability=all");
    writeFilters(EMPTY_FILTERS, params);
    expect(params.toString()).toBe("");
  });
});
