import { describe, expect, it } from "vitest";
import { testI18n, testSite as site } from "@/lib/site/test-site";
import { MIN_CATEGORY_SIZE, categoryById, categoryResults, visibleCategories } from "./categories";
import { filterChips } from "./filter-chips";
import { EMPTY_FILTERS } from "./filters";
import { parseSort, sortLabel, sortProducts } from "./sort";
import { computeSuperlatives, superlativeLabel } from "./superlatives";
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
const order = (sort: string, products = [light, mid, big]) => sortProducts(site, products, sort).map((p) => p.slug);

describe("sortProducts", () => {
  it("puts products without the value last instead of treating it as zero", () => {
    expect(order("burr-desc")).toEqual(["big", "mid", "light"]);
  });

  it("sorts weight by the lighter end of a range", () => {
    expect(order("weight-asc", [big, mid, light])).toEqual(["light", "mid", "big"]);
  });

  it("sorts any numeric parameter both ways, missing values last either way", () => {
    expect(order("weight-desc")).toEqual(["big", "mid", "light"]);
    expect(order("capacity-asc", [big, mid, light])).toEqual(["light", "mid", "big"]);
    expect(order("capacity-desc", [big, mid, light])).toEqual(["mid", "light", "big"]);
  });

  it("reads sort orders from the address and falls back to newest", () => {
    expect(parseSort(site, "height-asc")).toBe("height-asc");
    expect(parseSort(site, "burr-desc")).toBe("burr-desc");
    expect(parseSort(site, "name")).toBe("name");
    expect(parseSort(site, "height-up")).toBe("newest");
    expect(parseSort(site, "color-asc")).toBe("newest");
    expect(parseSort(site, null)).toBe("newest");
    const i18n = testI18n();
    expect(sortLabel(i18n, "weight-desc")).toBe("Heaviest");
    expect(sortLabel(i18n, "burr-asc")).toBe("Smallest burrs");
    expect(sortLabel(i18n, "newest")).toBe("Newest");
  });

  it("falls back to brand and model when no release year is known", () => {
    expect(sortProducts(site, [big, mid, light], "newest").map((p) => p.brand)).toEqual([
      "1Zpresso",
      "Baratza",
      "Niche",
    ]);
  });
});

describe("computeSuperlatives", () => {
  it("labels unique leaders, one label per product", () => {
    const badges = computeSuperlatives(site, [big, mid, light]);
    expect(Object.fromEntries(badges)).toEqual({ big: "burr_diameter", light: "weight", mid: "capacity" });
    expect(superlativeLabel(testI18n(), "capacity")).toBe("Biggest hopper");
  });

  it("skips ties", () => {
    const twin = makeProduct({ slug: "twin", specs: { burr_diameter: num(83) } });
    expect(computeSuperlatives(site, [big, twin]).has("big")).toBe(false);
  });
});

describe("categories", () => {
  it("builds scenes from the site pack, e.g. light hand grinders count as portable", () => {
    const portable = categoryById(site, "portable");
    const hand = (slug: string, weight?: number) =>
      makeProduct({ slug, specs: { grinder_type: choice("manual"), ...(weight ? { weight: num(weight) } : {}) } });
    expect(portable.matches(hand("a", 640))).toBe(true);
    expect(portable.matches(hand("b", 910))).toBe(false);
    expect(portable.matches(hand("c"))).toBe(false);
    expect(
      portable.matches(makeProduct({ slug: "d", specs: { grinder_type: choice("electric"), weight: num(500) } })),
    ).toBe(false);
  });

  it("falls back to all for unknown ids", () => {
    expect(categoryById(site, "nope").id).toBe("all");
  });

  it("writes result counts with the right plural", () => {
    const i18n = testI18n();
    expect(categoryResults(i18n, "all", 1)).toBe("1 grinder");
    expect(categoryResults(i18n, "scale", 3)).toBe("3 grinders with a built-in scale");
  });

  const scaled = Array.from({ length: MIN_CATEGORY_SIZE }, (_, i) =>
    makeProduct({ slug: `s${i}`, specs: { scale_dosing: flag(true) } }),
  );
  const plain = makeProduct({ slug: "plain" });

  it("hides categories that do not have enough products yet", () => {
    expect(visibleCategories(site, [plain, ...scaled.slice(0, MIN_CATEGORY_SIZE - 1)]).map((c) => c.id)).toEqual([
      "all",
    ]);
    expect(visibleCategories(site, [plain, ...scaled]).map((c) => c.id)).toEqual(["all", "scale"]);
  });

  it("hides categories that match every product, since they narrow nothing", () => {
    expect(visibleCategories(site, scaled).map((c) => c.id)).toEqual(["all"]);
  });
});

describe("filterChips", () => {
  it("removes exactly one condition per chip, with each language's units", () => {
    const filters = {
      ...EMPTY_FILTERS,
      brands: ["Niche", "Baratza"],
      choices: { shape: "flat" },
      ranges: { burr: { min: 48, max: 64 }, weight: { min: 500, max: 2000 } },
    };
    const chips = filterChips(testI18n(), filters);
    expect(chips.map((c) => c.label)).toEqual([
      "Niche",
      "Baratza",
      "Burrs 48–64 mm",
      "Weight 1.1–4.4 lb",
      "Flat burrs",
    ]);
    expect(chips[0]!.without).toEqual({ ...filters, brands: ["Baratza"] });
    expect(chips[2]!.without).toEqual({ ...filters, ranges: { weight: { min: 500, max: 2000 } } });
    // 德语用公制、德语的小数点；站点没给德语文字时，筛选名退回默认语言。
    expect(filterChips(testI18n("de"), filters)[3]!.label).toBe("Weight 0,5–2 kg");
  });
});
