import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { findProjectRoot } from "../site-config.js";
import type { BriefContext } from "./brief.js";
import type { LocaleGap } from "./gaps.js";
import { createLayout } from "./layout.js";
import { loadProfile } from "./profile.js";
import { planLocale } from "./plan.js";
import { temporaryDirectory } from "./test-support.js";

function setup() {
  const projectRoot = findProjectRoot();
  const root = temporaryDirectory();
  const templateLocalesDirectory = path.join(root, "apps", "site", "src", "locales");
  const siteLocalesDirectory = path.join(root, "sites", "demo", "locales");
  mkdirSync(templateLocalesDirectory, { recursive: true });
  mkdirSync(siteLocalesDirectory, { recursive: true });
  writeFileSync(
    path.join(templateLocalesDirectory, "en.json"),
    JSON.stringify({
      grammar: { lowercaseNames: "yes" },
      nav: { brands: "Brands", home: "{site} home" },
      units: { mm: "mm" },
    }),
  );
  writeFileSync(
    path.join(siteLocalesDirectory, "en.json"),
    JSON.stringify({ params: { weight: { name: "Weight", guide: ["One.", "Two."] } } }),
  );
  const briefContext: BriefContext = {
    projectRoot,
    siteId: "demo",
    siteName: "Demo Wiki",
    profile: loadProfile(projectRoot, "zh"),
    notes: { about: null, terms: {}, notes: {} },
  };
  const site = { siteId: "demo", defaultLocale: "en", templateLocalesDirectory, siteLocalesDirectory };
  return { root, layout: createLayout(root, "demo"), briefContext, site, templateLocalesDirectory };
}

const part = (paths: string[][], stale: string[][] = []) => ({
  file: "f",
  exists: false,
  problems: [],
  missingPaths: paths,
  stalePaths: stale,
});

function gap(overrides: Partial<LocaleGap>): LocaleGap {
  return {
    locale: "zh",
    tag: "zh-CN",
    ui: part([]),
    site: part([]),
    values: { total: 0, missing: [] },
    countries: { missing: [], codes: ["DE", "US"] },
    dataNote: null,
    ...overrides,
  };
}

describe("planLocale", () => {
  it("writes a source file with only what is missing, and a brief that names it", () => {
    const { layout, briefContext, site } = setup();
    const result = planLocale({
      site,
      layout,
      briefContext,
      gap: gap({
        ui: part([
          ["grammar", "lowercaseNames"],
          ["nav", "home"],
        ]),
        site: part([["params", "weight", "guide"]]),
        values: { total: 2, missing: [{ value: "Wood", parameter: "body_material", products: 2 }] },
      }),
      lanes: ["ui", "site", "values"],
    });
    expect(result.plans.map((plan) => [plan.lane, plan.count])).toEqual([
      ["ui", 2],
      ["site", 1],
      ["values", 1],
    ]);
    expect(result.skipped).toEqual([]);
    expect(JSON.parse(readFileSync(layout.sourceFile("zh", "ui"), "utf8"))).toEqual({
      grammar: { lowercaseNames: "yes" },
      nav: { home: "{site} home" },
    });
    expect(JSON.parse(readFileSync(layout.sourceFile("zh", "site"), "utf8"))).toEqual({
      params: { weight: { guide: ["One.", "Two."] } },
    });
    expect(JSON.parse(readFileSync(layout.sourceFile("zh", "values"), "utf8"))).toEqual([
      { value: "Wood", parameter: "body_material", products: 2 },
    ]);
    const brief = readFileSync(layout.briefFile("zh", "ui"), "utf8");
    expect(brief).toContain("共 2 处");
    // 译文文件还没有，这几项要交代苦工按习惯填值；语法选项是不是有要看它在不在文件里。
    expect(brief).toContain("`units`");
    expect(brief).toContain("`grammar.lowercaseNames`");
    expect(result.plans[0]?.title).toBe("翻译：模板界面文字（简体中文，demo）");
    expect(result.plans[1]?.timeoutMinutes).toBe(40);
  });

  it("puts sentences whose original changed into the same source file and tells the worker the old translation is void", () => {
    const { layout, briefContext, site } = setup();
    const result = planLocale({
      site,
      layout,
      briefContext,
      gap: gap({ ui: part([["nav", "home"]], [["nav", "brands"]]), site: part([], [["params", "weight", "guide"]]) }),
      lanes: ["ui", "site"],
    });
    expect(result.plans.map((plan) => [plan.lane, plan.count, plan.stale])).toEqual([
      ["ui", 2, 1],
      ["site", 1, 1],
    ]);
    expect(JSON.parse(readFileSync(layout.sourceFile("zh", "ui"), "utf8"))).toEqual({
      nav: { brands: "Brands", home: "{site} home" },
    });
    expect(readFileSync(layout.briefFile("zh", "ui"), "utf8")).toContain(
      "共 2 处。其中 1 处的英语原文改过了，译文文件里已有的旧译文作废",
    );
    // 没有过期句子的路，任务书里不提这件事。
    const fresh = planLocale({ site, layout, briefContext, gap: gap({ ui: part([["nav", "home"]]) }), lanes: ["ui"] });
    expect(fresh.plans[0]?.stale).toBe(0);
    expect(readFileSync(layout.briefFile("zh", "ui"), "utf8")).not.toContain("旧译文作废");
  });

  it("only mentions the items the language file does not have yet", () => {
    const { layout, briefContext, site, templateLocalesDirectory } = setup();
    writeFileSync(
      path.join(templateLocalesDirectory, "zh.json"),
      JSON.stringify({ grammar: { lowercaseNames: "no" }, units: { mm: "mm", rpm: "rpm" } }),
    );
    planLocale({ site, layout, briefContext, gap: gap({ ui: part([["nav", "home"]]) }), lanes: ["ui"] });
    const brief = readFileSync(layout.briefFile("zh", "ui"), "utf8");
    expect(brief).not.toContain("`units`");
    expect(brief).not.toContain("`grammar.lowercaseNames`");
    expect(brief).toContain("`countries.inSentence`");
  });

  it("skips lanes that are complete and explains why the data phrases cannot be checked", () => {
    const { layout, briefContext, site } = setup();
    const done = planLocale({
      site,
      layout,
      briefContext,
      gap: gap({ values: { total: 5, missing: [] } }),
      lanes: ["ui", "site", "values"],
    });
    expect(done.plans).toEqual([]);
    expect(done.skipped.map((item) => item.reason)).toEqual([
      "模板界面文字都翻全了",
      "站点文字都翻全了",
      "数据原话 5 条都有译文了",
    ]);
    const blind = planLocale({
      site,
      layout,
      briefContext,
      gap: gap({ values: null, countries: null, dataNote: "还没有导出网站数据" }),
      lanes: ["values"],
    });
    expect(blind.skipped).toEqual([{ lane: "values", reason: "没法查数据原话：还没有导出网站数据" }]);
  });

  it("plans only the lanes asked for", () => {
    const { layout, briefContext, site } = setup();
    const result = planLocale({
      site,
      layout,
      briefContext,
      gap: gap({ ui: part([["nav", "home"]]), site: part([["params", "weight", "name"]]) }),
      lanes: ["site"],
    });
    expect(result.plans.map((plan) => plan.lane)).toEqual(["site"]);
  });
});
