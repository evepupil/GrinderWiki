import { describe, expect, it } from "vitest";
import { parseProduct, type StoredProduct } from "@wiki-forge/catalog";
import { productFile, source, testCategory } from "../../../../packages/catalog/src/test-fixtures.js";
import { currencyParameterKeys, sourceAgeLines, sourceAges, STALE_AFTER_DAYS } from "./source-age.js";

const today = new Date("2026-10-01T12:00:00Z");

const fact = (value: unknown, unit: string | null, dates: readonly string[]) => ({
  value,
  unit,
  sources: dates.map((retrievedAt) => source({ retrievedAt })),
});

/** 一款产品；weight 的来源取页日期按给的写，给 null 就没有这项参数。 */
function stored(slug: string, weightDates: readonly string[] | null): StoredProduct {
  const facts: Record<string, unknown> = {
    grinder_type: fact("manual", null, ["2026-09-29"]),
    burr_diameter: fact(48, "mm", ["2026-09-29"]),
    capacity: fact(40, "g", ["2026-09-29"]),
  };
  if (weightDates !== null) facts["weight"] = fact(600, "g", weightDates);
  return { ...parseProduct(productFile({ slug, facts }), testCategory), images: [] };
}

describe("currencyParameterKeys", () => {
  it("picks the parameters shown as dollar prices", () => {
    const display = {
      parameters: {
        msrp: { display: "currency", better: "lower" },
        weight: { better: "lower" },
        price: { display: "currency" },
      },
    };
    expect(currencyParameterKeys(display)).toEqual(["msrp", "price"]);
  });

  it("finds nothing in a display config without parameters", () => {
    expect(currencyParameterKeys(null)).toEqual([]);
    expect(currencyParameterKeys({})).toEqual([]);
    expect(currencyParameterKeys({ parameters: [] })).toEqual([]);
  });
});

describe("sourceAges", () => {
  it("takes each product's freshest source, then the oldest of those", () => {
    const products = [
      stored("a-fresh", ["2026-09-01", "2026-09-28"]),
      stored("b-old", ["2026-08-01"]),
      stored("c-none", null),
    ];
    expect(sourceAges(products, ["weight"], today)).toEqual([
      { key: "weight", products: 2, oldest: "2026-08-01", oldestDays: 61, stale: 1 },
    ]);
  });

  it("leaves out a parameter that no product has", () => {
    expect(sourceAges([stored("a-one", ["2026-09-28"])], ["msrp"], today)).toEqual([]);
  });

  it("counts a source exactly at the limit as still fresh", () => {
    const limit = new Date(today.getTime() - STALE_AFTER_DAYS * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const [age] = sourceAges([stored("a-limit", [limit])], ["weight"], today);
    expect(age?.oldestDays).toBe(STALE_AFTER_DAYS);
    expect(age?.stale).toBe(0);
  });
});

describe("sourceAgeLines", () => {
  const label = (key: string) => `标价 ${key}`;

  it("says nothing when no parameter changes over time", () => {
    expect(sourceAgeLines([], label)).toEqual([]);
  });

  it("only reports the date when everything is fresh", () => {
    const lines = sourceAgeLines([{ key: "msrp", products: 74, oldest: "2026-10-01", oldestDays: 0, stale: 0 }], label);
    expect(lines).toHaveLength(2);
    expect(lines[1]).toContain("74 款");
    expect(lines[1]).toContain("2026-10-01");
    expect(lines[1]).not.toContain("重取");
  });

  it("asks to refetch before releasing when some are too old", () => {
    const lines = sourceAgeLines(
      [{ key: "msrp", products: 74, oldest: "2026-08-01", oldestDays: 61, stale: 12 }],
      label,
    );
    expect(lines[1]).toContain("超过 30 天的有 12 款");
    expect(lines[1]).toContain("发布前建议先重取");
  });
});
