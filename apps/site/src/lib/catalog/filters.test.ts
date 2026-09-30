import { describe, expect, it } from "vitest";
import { testSite as site } from "@/lib/site/test-site";
import {
  activeFilterCount,
  countFeature,
  countOptions,
  EMPTY_FILTERS,
  filterById,
  histogram,
  matchesFilters,
  numericBounds,
  parseFilters,
  withChoice,
  withFeature,
  withRange,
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
const slugs = (filters: FilterState) => all.filter((p) => matchesFilters(site, p, filters)).map((p) => p.slug);

describe("matchesFilters", () => {
  it("shows only products on sale by default", () => {
    expect(slugs(EMPTY_FILTERS)).toEqual(["encore", "duo", "q"]);
    expect(slugs(with_({ includeUnavailable: true }))).toHaveLength(4);
  });

  it("combines brand and choice conditions from the site pack", () => {
    expect(slugs(with_({ brands: ["Baratza", "1Zpresso"], choices: { shape: "conical" } }))).toEqual(["encore", "q"]);
    expect(slugs(with_({ choices: { type: "manual" } }))).toEqual(["q"]);
  });

  it("matches the brand's country and leaves out brands without one", () => {
    const nowhere = makeProduct({ slug: "nowhere" });
    const filters = with_({ countries: ["US", "TW"] });
    expect([...all, nowhere].filter((p) => matchesFilters(site, p, filters)).map((p) => p.slug)).toEqual([
      "encore",
      "q",
    ]);
  });

  it("matches numeric ranges by overlap and never guesses missing values", () => {
    expect(matchesFilters(site, q, with_({ ranges: { weight: { min: 500, max: 600 } } }))).toBe(true);
    expect(matchesFilters(site, q, with_({ ranges: { weight: { min: 530, max: 600 } } }))).toBe(false);
    expect(matchesFilters(site, q, with_({ ranges: { burr: { min: 0, max: 100 } } }))).toBe(false);
  });

  it("requires an explicit yes for a feature switch", () => {
    expect(slugs(with_({ features: ["scale"], includeUnavailable: true }))).toEqual(["forte-bg"]);
  });
});

describe("countOptions", () => {
  it("counts each option as if only that filter changed", () => {
    const filters = with_({ choices: { type: "electric" }, brands: ["Baratza", "Niche", "1Zpresso"] });
    const counts = countOptions(site, all, filters, "type", ["electric", "manual"]);
    expect(Object.fromEntries(counts)).toEqual({ electric: 2, manual: 1 });
  });

  it("applies the other filters when counting brands", () => {
    const counts = countOptions(site, all, with_({ choices: { shape: "flat" } }), "brands", [
      "Baratza",
      "Niche",
      "1Zpresso",
    ]);
    expect(Object.fromEntries(counts)).toEqual({ Baratza: 0, Niche: 1, "1Zpresso": 0 });
  });

  it("counts countries and feature switches under the other chosen conditions", () => {
    const counts = countOptions(site, all, with_({ choices: { type: "electric" } }), "countries", ["GB", "TW", "US"]);
    expect(Object.fromEntries(counts)).toEqual({ GB: 1, TW: 0, US: 1 });
    const scale = filterById(site, "scale")!;
    expect(countFeature(site, all, with_({ includeUnavailable: true }), scale)).toBe(1);
  });
});

describe("activeFilterCount and updates", () => {
  it("counts each chosen brand and each other condition once", () => {
    expect(activeFilterCount(EMPTY_FILTERS)).toBe(0);
    const filters = with_({
      brands: ["A", "B"],
      choices: { shape: "flat" },
      ranges: { burr: { min: 1, max: 2 } },
      features: ["scale"],
    });
    expect(activeFilterCount(filters)).toBe(5);
    expect(activeFilterCount(with_({ countries: ["IT", "DE"] }))).toBe(2);
  });

  it("sets and clears one condition without touching the others", () => {
    const filters = withRange(withChoice(EMPTY_FILTERS, "type", "manual"), "weight", { min: 1, max: 2 });
    expect(filters.choices).toEqual({ type: "manual" });
    expect(withChoice(filters, "type", null)).toEqual({ ...filters, choices: {} });
    expect(withFeature(withFeature(filters, "scale", true), "scale", false)).toEqual(filters);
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
      choices: { type: "electric" },
      ranges: { burr: { min: 48, max: 64 }, weight: { min: 500, max: 2000 } },
      includeUnavailable: true,
    });
    const params = new URLSearchParams("c=electric");
    writeFilters(site, filters, params);
    expect(params.get("c")).toBe("electric");
    expect(params.get("burr")).toBe("48-64");
    expect(parseFilters(site, params, brands)).toEqual(filters);
  });

  it("reads countries case-insensitively and keeps only known ones", () => {
    const filters = with_({ countries: ["IT", "US"] });
    const params = new URLSearchParams();
    writeFilters(site, filters, params);
    expect(params.get("country")).toBe("IT,US");
    expect(parseFilters(site, new URLSearchParams("country=it,us,XX,it"), brands, ["IT", "US"])).toEqual(filters);
  });

  it("ignores values outside the whitelist and malformed ranges", () => {
    const params = new URLSearchParams("brand=Niche,Evil,Niche&type=robot&shape=flat&burr=64-48&weight=abc&scale=yes");
    expect(parseFilters(site, params, brands)).toEqual(with_({ brands: ["Niche"], choices: { shape: "flat" } }));
  });

  it("removes keys for cleared conditions", () => {
    const params = new URLSearchParams("brand=Niche&shape=flat&scale=1&availability=all");
    writeFilters(site, EMPTY_FILTERS, params);
    expect(params.toString()).toBe("");
  });
});
