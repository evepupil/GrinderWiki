import { describe, expect, it } from "vitest";
import { acceptedUnits, convertValue } from "./units.js";

describe("convertValue", () => {
  it("converts imperial units to the canonical unit with one decimal", () => {
    expect(convertValue(1.3, "lb", "g")).toEqual({ ok: true, value: 589.7 });
    expect(convertValue(5.5, "in", "mm")).toEqual({ ok: true, value: 139.7 });
    expect(convertValue(10.6, "oz", "g")).toEqual({ ok: true, value: 300.5 });
    expect(convertValue(2.3, "kg", "g")).toEqual({ ok: true, value: 2300 });
  });

  it("keeps canonical values untouched", () => {
    expect(convertValue(48, "mm", "mm")).toEqual({ ok: true, value: 48 });
    expect(convertValue(3.5, "g/s", "g/s")).toEqual({ ok: true, value: 3.5 });
    expect(convertValue(150, "W", "W")).toEqual({ ok: true, value: 150 });
  });

  it("converts both ends of a range", () => {
    expect(convertValue({ min: 1.2, max: 1.4 }, "oz", "g")).toEqual({ ok: true, value: { min: 34, max: 39.7 } });
  });

  it("accepts common spellings", () => {
    expect(convertValue(2, "lbs", "g")).toEqual({ ok: true, value: 907.2 });
    expect(convertValue(1, "Inches", "mm")).toEqual({ ok: true, value: 25.4 });
    expect(convertValue(1400, "r/min", "rpm")).toEqual({ ok: true, value: 1400 });
    expect(convertValue(1400, "U/min", "rpm")).toEqual({ ok: true, value: 1400 });
  });

  it("converts voltage, frequency, dollars and warranty periods", () => {
    expect(convertValue(120, "V", "V")).toEqual({ ok: true, value: 120 });
    expect(convertValue({ min: 100, max: 120 }, "VAC", "V")).toEqual({ ok: true, value: { min: 100, max: 120 } });
    expect(convertValue(60, "Hertz", "Hz")).toEqual({ ok: true, value: 60 });
    expect(convertValue(149.95, "$", "USD")).toEqual({ ok: true, value: 149.95 });
    expect(convertValue(699, "USD", "USD")).toEqual({ ok: true, value: 699 });
    // 保修期限存成月：1 年 = 12 个月；上市年份仍是日历年，数字不动
    expect(convertValue(2, "years", "month")).toEqual({ ok: true, value: 24 });
    expect(convertValue(1.5, "yr", "month")).toEqual({ ok: true, value: 18 });
    expect(convertValue(24, "months", "month")).toEqual({ ok: true, value: 24 });
    expect(convertValue(2021, "year", "year")).toEqual({ ok: true, value: 2021 });
    expect(convertValue(2, "month", "year").ok).toBe(false);
    // 日元标价照抄数字；「円」「yen」都认，美元不能当日元填
    expect(convertValue(5000, "JPY", "JPY")).toEqual({ ok: true, value: 5000 });
    expect(convertValue(5000, "円", "JPY")).toEqual({ ok: true, value: 5000 });
    expect(convertValue(5000, "Yen", "JPY")).toEqual({ ok: true, value: 5000 });
    expect(convertValue(50, "USD", "JPY").ok).toBe(false);
    expect(convertValue(5, "V", "Hz").ok).toBe(false);
  });

  it("rejects units that cannot become the target, such as volume for bean weight", () => {
    const result = convertValue(250, "ml", "g");
    expect(result.ok).toBe(false);
    expect(result.ok ? "" : result.message).toContain("g、kg、lb、oz");
    expect(convertValue(40, "mm", "g").ok).toBe(false);
  });

  it("lists the units a worker may use", () => {
    expect(acceptedUnits("mm")).toEqual(["mm", "cm", "in"]);
    expect(acceptedUnits("W")).toEqual(["W"]);
    expect(acceptedUnits("V")).toEqual(["V"]);
    expect(acceptedUnits("USD")).toEqual(["USD"]);
    expect(acceptedUnits("year")).toEqual(["year"]);
    expect(acceptedUnits("month")).toEqual(["year", "month"]);
  });
});
