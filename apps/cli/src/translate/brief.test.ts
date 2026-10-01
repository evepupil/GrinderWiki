import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { findProjectRoot } from "../site-config.js";
import {
  fixBrief,
  laneBrief,
  returnBrief,
  reviewBrief,
  specialItems,
  translationRules,
  verifyCommand,
  type BriefContext,
} from "./brief.js";
import type { SiteNotes } from "./notes.js";
import { loadProfile } from "./profile.js";
import { fillTemplate, toPosix } from "./template.js";
import { temporaryDirectory } from "./test-support.js";

const projectRoot = findProjectRoot();

const notes: SiteNotes = {
  about: "Grinder Wiki 是咖啡磨豆机的参数百科。",
  terms: { grinder: { zh: "磨豆机", de: "Kaffeemühle" }, hopper: { zh: "豆仓" } },
  notes: { zh: ["这个站的型号名一律保持英文原样。"] },
};

function context(locale: string, siteNotes: SiteNotes = notes): BriefContext {
  return {
    projectRoot,
    siteId: "demo",
    siteName: "Demo Wiki",
    profile: loadProfile(projectRoot, locale),
    notes: siteNotes,
  };
}

describe("fillTemplate", () => {
  it("fills every blank, including values that contain dollar signs", () => {
    expect(fillTemplate("把 <<甲>> 翻成 <<乙>>，<<甲>> 只写一次", { 甲: "$& 原文", 乙: "中文" })).toBe(
      "把 $& 原文 翻成 中文，$& 原文 只写一次",
    );
  });

  it("refuses to send a blank to the worker", () => {
    expect(() => fillTemplate("<<甲>> 和 <<乙>>", { 甲: "x" })).toThrow("<<乙>>");
  });

  it("writes paths with forward slashes", () => {
    expect(toPosix("C:\\code\\wiki\\a.json")).toBe("C:/code/wiki/a.json");
  });
});

describe("language profile", () => {
  it("loads every profile shipped with the skill", () => {
    for (const code of ["zh", "de", "fr", "es", "ja"]) expect(loadProfile(projectRoot, code).code).toBe(code);
  });

  it("explains how to add a language that has no profile yet", () => {
    expect(() => loadProfile(projectRoot, "xx")).toThrow("zh.json");
  });

  it("knows the country names a language writes differently from the system, and that most write none", () => {
    expect(loadProfile(projectRoot, "zh").countryNames).toEqual({ TW: "中国台湾" });
    expect(loadProfile(projectRoot, "de").countryNames).toEqual({});
  });

  it("refuses country names that are not a map of code to spelling", () => {
    const root = temporaryDirectory();
    const directory = path.join(root, ".claude", "skills", "wiki-translate", "languages");
    mkdirSync(directory, { recursive: true });
    const real = path.join(projectRoot, ".claude", "skills", "wiki-translate", "languages", "zh.json");
    cpSync(real, path.join(directory, "zh.json"));
    const profile = JSON.parse(readFileSync(real, "utf8")) as Record<string, unknown>;
    writeFileSync(path.join(directory, "zh.json"), JSON.stringify({ ...profile, countryNames: ["TW"] }));
    expect(() => loadProfile(root, "zh")).toThrow("countryNames");
    writeFileSync(path.join(directory, "zh.json"), JSON.stringify({ ...profile, countryNames: { TW: 1 } }));
    expect(() => loadProfile(root, "zh")).toThrow("countryNames");
  });
});

describe("translationRules", () => {
  it("carries the plural rule, the tone, and the language's own requirements and the site's, numbered", () => {
    const rules = translationRules(context("zh"));
    expect(rules).toContain("中文没有单复数");
    expect(rules).toContain("2. 语气：");
    expect(rules).toContain("3. 数字和单位由网站按语言排好");
    expect(rules).toContain("4. 标点用中文全角标点");
    expect(rules).toContain("9. 这个站的型号名一律保持英文原样。");
  });
});

describe("lane briefs", () => {
  const base = {
    locale: "zh",
    sourceFile: "C:\\p\\.fleet\\ui.source.json",
    resultFile: "C:\\p\\.fleet\\ui.result.json",
  };

  it("fills the interface text brief: files, count, verify command and the items to fill by habit", () => {
    const text = laneBrief(context("zh"), {
      ...base,
      lane: "ui",
      count: 221,
      specialPaths: ["grammar.lowercaseNames", "units", "countries.inSentence"],
      countryCodes: [],
    });
    expect(text).toContain("C:/p/.fleet/ui.source.json");
    expect(text).toContain("共 221 处");
    expect(text).toContain("pnpm wiki translate verify --site demo --locale zh --lane ui");
    expect(text).toContain('`grammar.lowercaseNames`：写 "no"');
    expect(text).toContain('"rpm": "rpm"');
    expect(text).toContain("这门语言不用写，省略这一组");
    expect(text).not.toContain("format.listSeparator");
    expect(text).not.toMatch(/<<.+>>/);
  });

  it("leaves the habit section out when the language file already has those items", () => {
    const text = laneBrief(context("zh"), { ...base, lane: "ui", count: 3, specialPaths: [], countryCodes: [] });
    expect(text).not.toContain("单独写的几项");
  });

  it("asks for the country spellings of the data's countries when the language needs them", () => {
    const text = laneBrief(context("de"), {
      ...base,
      locale: "de",
      lane: "ui",
      count: 5,
      specialPaths: ["countries.inSentence"],
      countryCodes: ["DE", "US"],
    });
    expect(text).toContain("下面这 2 个国家代码");
    expect(text).toContain("DE US");
    expect(text).toContain("aus {country}");
  });

  it("puts the site background and the agreed terms into the site text brief", () => {
    const text = laneBrief(context("zh"), { ...base, lane: "site", count: 100, specialPaths: [], countryCodes: [] });
    expect(text).toContain("Grinder Wiki 是咖啡磨豆机的参数百科。");
    expect(text).toContain("- grinder → 磨豆机");
    expect(text).toContain("- hopper → 豆仓");
    expect(text).not.toContain("Kaffeemühle");
    expect(text).toContain("pnpm wiki translate verify --site demo --locale zh --lane site");
    // 站点文字里的词会被填进模板已经翻好的句子，让苦工对照着读。
    expect(text).toContain(`${toPosix(projectRoot)}/apps/site/src/locales/zh.json`);
  });

  it("says so when the site has no agreed terms yet", () => {
    const text = laneBrief(context("zh", { about: null, terms: {}, notes: {} }), {
      ...base,
      lane: "site",
      count: 1,
      specialPaths: [],
      countryCodes: [],
    });
    expect(text).toContain("还没有定下的固定译法");
    expect(text).toContain("这是 Demo Wiki 的产品参数百科网站");
  });

  it("numbers the language's own requirements after the four data phrase rules", () => {
    const text = laneBrief(context("zh"), { ...base, lane: "values", count: 181, specialPaths: [], countryCodes: [] });
    expect(text).toContain("网站上 181 条要翻的文字参数值");
    expect(text).toContain("5. 标点用中文全角标点");
    expect(text).not.toMatch(/<<.+>>/);
  });
});

describe("review, fix and return briefs", () => {
  it("lists the files to compare, and a values table that holds both sides", () => {
    const text = reviewBrief(context("zh"), [
      { lane: "ui", source: "C:\\p\\en.json", translated: "C:\\p\\zh.json" },
      { lane: "values", source: "C:\\p\\values.json", translated: "C:\\p\\values.json" },
    ]);
    expect(text).toContain("模板界面文字（路：ui）：原文 `C:/p/en.json`，译文 `C:/p/zh.json`");
    expect(text).toContain(
      '数据原话（路：values）：对照表 `C:/p/values.json`，每项 { "original": 原话, "translation": 译文 }',
    );
    expect(text).toContain("- 标点用中文全角标点");
    expect(text).not.toMatch(/<<.+>>/);
  });

  it("lists each issue for the worker and names the file to change", () => {
    const text = fixBrief(context("zh"), "zh", "site", "C:\\p\\site.result.json", [
      { key: "nav.home", current: "主页", problem: "和别处说法不一致", suggestion: "首页" },
    ]);
    expect(text).toContain("1. 键 `nav.home`");
    expect(text).toContain("建议：首页");
    expect(text).toContain("C:/p/site.result.json");
    expect(text).toContain("--lane site");
  });

  it("hands the failed check's problems back as a list", () => {
    const text = returnBrief(context("zh"), "zh", "ui", "C:\\p\\ui.result.json", [
      "nav.home：句式写坏了",
      "count：缺 other",
    ]);
    expect(text).toContain("- nav.home：句式写坏了\n- count：缺 other");
    expect(text).toContain(verifyCommand("demo", "zh", "ui"));
  });
});

describe("specialItems", () => {
  it("fills the language's habits into the items", () => {
    const items = specialItems(loadProfile(projectRoot, "ja"), ["JP"]);
    expect(items.map((item) => item.path)).toEqual([
      "grammar.lowercaseNames",
      "format.listSeparator",
      "glossary.alphabet",
      "units",
      "countries.inSentence",
      "noun",
    ]);
    expect(items[1]?.text).toContain('"、"');
    expect(items[4]?.text).toContain("アメリカ");
  });

  it("asks for country spellings only in a language that writes some differently", () => {
    const zh = specialItems(loadProfile(projectRoot, "zh"), []);
    expect(zh.find((item) => item.path === "countryNames")?.text).toContain("TW 写「中国台湾」");
    expect(specialItems(loadProfile(projectRoot, "de"), []).some((item) => item.path === "countryNames")).toBe(false);
  });
});
