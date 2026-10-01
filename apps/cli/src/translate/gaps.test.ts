import { describe, expect, it } from "vitest";
import { parseGapReport, parseGapReports } from "./gaps.js";

const file = (missing: string[][], stale: string[][] = []) => ({
  label: "x",
  file: "apps/site/src/locales/zh.json",
  exists: false,
  problems: [],
  missing: missing.map((path) => path.join(".")),
  missingPaths: missing,
  stale: stale.map((path) => path.join(".")),
  stalePaths: stale,
  unrecorded: 0,
});

const report = {
  site: "demo",
  locales: [
    {
      locale: "zh",
      tag: "zh-CN",
      ui: file([["nav", "home"]]),
      site: file([], [["params", "weight", "name"]]),
      values: { total: 3, missing: [{ value: "Wood", parameter: "body_material", products: 2 }] },
      countries: { missing: ["TW"], codes: ["DE", "TW", "US"] },
      dataNote: null,
    },
    {
      locale: "de",
      tag: "de-DE",
      ui: file([]),
      site: file([]),
      values: null,
      countries: null,
      dataNote: "还没有导出网站数据",
    },
  ],
};

describe("parseGapReport", () => {
  it("reads one language's gaps out of the check result", () => {
    const gap = parseGapReport(JSON.stringify(report), "zh");
    expect(gap.tag).toBe("zh-CN");
    expect(gap.ui.missingPaths).toEqual([["nav", "home"]]);
    expect(gap.ui.stalePaths).toEqual([]);
    expect(gap.site.stalePaths).toEqual([["params", "weight", "name"]]);
    expect(gap.ui.exists).toBe(false);
    expect(gap.values).toEqual({ total: 3, missing: [{ value: "Wood", parameter: "body_material", products: 2 }] });
    expect(gap.countries).toEqual({ missing: ["TW"], codes: ["DE", "TW", "US"] });
    expect(gap.dataNote).toBeNull();
  });

  it("passes on that the data could not be checked", () => {
    const gap = parseGapReport(JSON.stringify(report), "de");
    expect(gap.values).toBeNull();
    expect(gap.countries).toBeNull();
    expect(gap.dataNote).toBe("还没有导出网站数据");
  });

  it("reads every language in the check result when it was run for all of them", () => {
    const gaps = parseGapReports(JSON.stringify(report));
    expect(gaps.map((gap) => gap.locale)).toEqual(["zh", "de"]);
    expect(gaps[1]?.dataNote).toBe("还没有导出网站数据");
    expect(() => parseGapReports("{}")).toThrow("没有 locales");
  });

  it("complains about a language the check did not cover and about a malformed result", () => {
    expect(() => parseGapReport(JSON.stringify(report), "fr")).toThrow("没有语言 fr");
    expect(() => parseGapReport("{}", "zh")).toThrow("没有 locales");
    const broken = { locales: [{ ...report.locales[0], ui: { ...file([]), missingPaths: "oops" } }] };
    expect(() => parseGapReport(JSON.stringify(broken), "zh")).toThrow("missingPaths");
    const oldFormat = { locales: [{ ...report.locales[0], ui: { ...file([]), stalePaths: undefined } }] };
    expect(() => parseGapReport(JSON.stringify(oldFormat), "zh")).toThrow("stalePaths");
  });
});
