import { writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { loadSiteContext } from "../site-config.js";
import { collectDebtRows, debtLines, debtOf, describeDebt, hasDebt, untranslatedBlock, type DebtRow } from "./debt.js";
import type { LocaleGap } from "./gaps.js";
import { argAfter, exampleProject, fakeRunner } from "./test-support.js";

const part = (missing: number, stale: number, problems = 0) => ({
  file: "x.json",
  exists: true,
  problems: Array.from({ length: problems }, () => "写坏了"),
  missingPaths: Array.from({ length: missing }, (_, index) => ["a", String(index)]),
  stalePaths: Array.from({ length: stale }, (_, index) => ["b", String(index)]),
});

function gap(overrides: Partial<LocaleGap> = {}): LocaleGap {
  return {
    locale: "de",
    tag: "de-DE",
    ui: part(0, 0),
    site: part(0, 0),
    values: { total: 10, missing: [] },
    countries: { missing: [], codes: ["DE"] },
    dataNote: null,
    ...overrides,
  };
}

const noDebt = debtOf(gap());

describe("debtOf", () => {
  it("adds up what is missing and stale in both text files, the data phrases and the countries", () => {
    const debt = debtOf(
      gap({
        ui: part(2, 1, 1),
        site: part(3, 4),
        values: { total: 10, missing: [{ value: "Wood", parameter: "body", products: 2 }] },
        countries: { missing: ["TW", "CH"], codes: [] },
      }),
    );
    expect(debt).toEqual({ problems: 1, missing: 5, stale: 5, phrases: 1, countries: 2, dataNote: null });
  });

  it("counts a language whose data could not be checked as owing, with the reason", () => {
    const debt = debtOf(gap({ values: null, countries: null, dataNote: "还没有导出网站数据" }));
    expect(debt.dataNote).toBe("还没有导出网站数据");
    expect(hasDebt(debt)).toBe(true);
  });

  it("has no debt when everything is translated and up to date", () => {
    expect(hasDebt(noDebt)).toBe(false);
  });
});

describe("describeDebt", () => {
  it("lists only the parts that are not zero", () => {
    expect(describeDebt({ ...noDebt, missing: 12, phrases: 5 })).toBe("还没翻 12 句、数据原话 5 条没有译文");
    expect(describeDebt({ ...noDebt, stale: 3, countries: 1, problems: 2 })).toBe(
      "2 处必须改、过期 3 句、1 个国家没写句中写法",
    );
    expect(describeDebt({ ...noDebt, dataNote: "还没有导出网站数据" })).toBe("数据原话没法查（还没有导出网站数据）");
  });
});

const row = (name: string, published: boolean, overrides: Partial<DebtRow["debt"]> = {}): DebtRow => ({
  locale: name,
  name,
  published,
  debt: { ...noDebt, ...overrides },
});

describe("debtLines", () => {
  it("says there is none when nothing is owed, and says nothing for a site with only the default language", () => {
    expect(debtLines([row("德语", false), row("法语", true)])).toEqual(["译文欠账：没有"]);
    expect(debtLines([])).toEqual([]);
  });

  it("lists the languages that owe something and marks the ones that are already live", () => {
    const lines = debtLines([
      row("德语", false, { missing: 12 }),
      row("法语", true, { phrases: 2 }),
      row("日语", false),
    ]);
    expect(lines[0]).toContain("上线前一次补齐");
    expect(lines.slice(1)).toEqual(["  德语：还没翻 12 句", "  法语（已上线）：数据原话 2 条没有译文"]);
  });
});

describe("untranslatedBlock", () => {
  it("lets a release through when the languages that owe something are not live yet", () => {
    expect(untranslatedBlock("grinders", [row("德语", false, { missing: 12 }), row("法语", true)])).toBeNull();
  });

  it("blocks a live language that owes something, says how to catch up and how to go ahead anyway", () => {
    const message = untranslatedBlock("grinders", [
      row("德语", true, { stale: 2 }),
      row("日语", false, { missing: 9 }),
    ]);
    expect(message).toContain("没有发布");
    expect(message).toContain("德语：过期 2 句");
    expect(message).not.toContain("日语");
    expect(message).toContain("pnpm wiki translate dispatch --site grinders --locale all");
    expect(message).toContain("--allow-untranslated");
  });

  it("blocks a live language whose data could not be checked", () => {
    expect(untranslatedBlock("grinders", [row("德语", true, { dataNote: "还没有导出网站数据" })])).toContain(
      "数据原话没法查",
    );
  });
});

describe("collectDebtRows", () => {
  it("checks every listed language but the default in one go and marks the live ones", () => {
    const root = exampleProject([
      { code: "de", tag: "de-DE", label: "Deutsch" },
      { code: "ja", tag: "ja-JP", label: "日本語", published: false },
    ]);
    const { run, calls } = fakeRunner((call) => {
      const json = argAfter(call.args, "--json");
      if (json === undefined) return { ok: false, output: "没给 --json" };
      const locales = ["de", "ja"].map((locale) => gap({ locale, ui: part(locale === "de" ? 3 : 0, 0) }));
      writeFileSync(json, JSON.stringify({ site: "example", locales }));
      return { ok: true, output: "" };
    });
    const rows = collectDebtRows(loadSiteContext("example", root), run);
    expect(calls).toHaveLength(1);
    expect(argAfter(calls[0]?.args ?? [], "--locale")).toBe("all");
    expect(rows.map((item) => [item.locale, item.name, item.published, item.debt.missing])).toEqual([
      ["de", "德语", true, 3],
      ["ja", "日语", false, 0],
    ]);
  });

  it("does not run the check at all for a site that only has its default language", () => {
    const { run, calls } = fakeRunner(() => ({ ok: true, output: "" }));
    expect(collectDebtRows(loadSiteContext("example", exampleProject()), run)).toEqual([]);
    expect(calls).toEqual([]);
  });

  it("complains when the check produced no result, so a release is never waved through by accident", () => {
    const root = exampleProject([{ code: "de", tag: "de-DE", label: "Deutsch" }]);
    const { run } = fakeRunner(() => ({ ok: false, output: "tsx 崩了" }));
    expect(() => collectDebtRows(loadSiteContext("example", root), run)).toThrow("翻译体检没有跑出结果");
  });
});
