import { describe, expect, it } from "vitest";
import { MIN_CATEGORY_SIZE, categoryById, visibleCategories } from "./categories";
import { filterChips } from "./filter-chips";
import { EMPTY_FILTERS } from "./filters";
import { sortProducts } from "./sort";
import { computeSuperlatives } from "./superlatives";
import { choice, flag, makeProduct, num, range } from "./test-fixtures";

const big = makeProduct({ slug: "big", brand: "Niche", specs: { burr_diameter: num(83), weight: num(5000) } });
const mid = makeProduct({
  slug: "mid",
  brand: "Baratza",
  specs: { burr_diameter: num(54), weight: num(4100), capacity: num(300) },
});
const light = makeProduct({
  slug: "light",
  brand: "1Zpresso",
  specs: { weight: range(480, 520), capacity: range(15, 20) },
});

describe("sortProducts", () => {
  it("puts products without the value last instead of treating it as zero", () => {
    expect(sortProducts([light, mid, big], "burr-desc").map((p) => p.slug)).toEqual(["big", "mid", "light"]);
  });

  it("sorts weight by the lighter end of a range", () => {
    expect(sortProducts([big, mid, light], "weight-asc").map((p) => p.slug)).toEqual(["light", "mid", "big"]);
  });

  it("falls back to brand and model when no release year is known", () => {
    expect(sortProducts([big, mid, light], "newest").map((p) => p.brand)).toEqual(["1Zpresso", "Baratza", "Niche"]);
  });
});

describe("computeSuperlatives", () => {
  it("labels unique leaders, one label per product", () => {
    const badges = computeSuperlatives([big, mid, light]);
    expect(Object.fromEntries(badges)).toEqual({ big: "Largest burrs", light: "Lightest", mid: "Biggest hopper" });
  });

  it("skips ties", () => {
    const twin = makeProduct({ slug: "twin", specs: { burr_diameter: num(83) } });
    expect(computeSuperlatives([big, twin]).has("big")).toBe(false);
  });
});

describe("categories", () => {
  it("treats light hand grinders as portable", () => {
    const portable = categoryById("portable");
    expect(
      portable.matches(makeProduct({ slug: "a", specs: { grinder_type: choice("manual"), weight: num(640) } })),
    ).toBe(true);
    expect(
      portable.matches(makeProduct({ slug: "b", specs: { grinder_type: choice("manual"), weight: num(910) } })),
    ).toBe(false);
    expect(portable.matches(makeProduct({ slug: "c", specs: { grinder_type: choice("manual") } }))).toBe(false);
    expect(
      portable.matches(makeProduct({ slug: "d", specs: { grinder_type: choice("electric"), weight: num(500) } })),
    ).toBe(false);
  });

  it("falls back to all for unknown ids", () => {
    expect(categoryById("nope").id).toBe("all");
  });

  const scaled = Array.from({ length: MIN_CATEGORY_SIZE }, (_, i) =>
    makeProduct({ slug: `s${i}`, specs: { scale_dosing: flag(true) } }),
  );
  const plain = makeProduct({ slug: "plain" });

  it("hides categories that do not have enough products yet", () => {
    expect(visibleCategories([plain, ...scaled.slice(0, MIN_CATEGORY_SIZE - 1)]).map((c) => c.id)).toEqual(["all"]);
    expect(visibleCategories([plain, ...scaled]).map((c) => c.id)).toEqual(["all", "scale"]);
  });

  it("hides categories that match every product, since they narrow nothing", () => {
    expect(visibleCategories(scaled).map((c) => c.id)).toEqual(["all"]);
  });
});

describe("filterChips", () => {
  it("removes exactly one condition per chip", () => {
    const filters = { ...EMPTY_FILTERS, brands: ["Niche", "Baratza"], burr: { min: 48, max: 64 } };
    const chips = filterChips(filters);
    expect(chips.map((c) => c.label)).toEqual(["Niche", "Baratza", "Burrs 48–64 mm"]);
    expect(chips[0]!.without).toEqual({ ...filters, brands: ["Baratza"] });
    expect(chips[2]!.without).toEqual({ ...filters, burr: null });
  });
});
