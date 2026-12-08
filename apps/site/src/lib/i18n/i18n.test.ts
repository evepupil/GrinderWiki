import { describe, expect, it } from "vitest";
import deMessages from "@/locales/de.json";
import enMessages from "@/locales/en.json";
import esMessages from "@/locales/es.json";
import frMessages from "@/locales/fr.json";
import jaMessages from "@/locales/ja.json";
import zhMessages from "@/locales/zh.json";
import type { ParamDef } from "@/lib/site/model";
import type { MessageTree } from "@/lib/site/schema";
import { testI18n, testSite as site } from "@/lib/site/test-site";
import { clientMessages, lookupText, mergeMessages } from "./messages";
import { languageAlternates, localizePath, splitLocalePath } from "./paths";
import { createI18n } from "./translator";
import { formatNumeric } from "./units";

describe("mergeMessages", () => {
  it("lets later layers win, deep inside nested groups", () => {
    const merged = mergeMessages(
      { nav: { brands: "Brands", glossary: "Glossary" }, noun: { one: "product" } },
      { noun: { one: "grinder" } },
      { nav: { brands: "Marken" } },
    );
    expect(merged).toEqual({ nav: { brands: "Marken", glossary: "Glossary" }, noun: { one: "grinder" } });
    expect(lookupText(merged, ["nav", "glossary"])).toBe("Glossary");
    expect(lookupText(merged, ["nav"])).toBeUndefined();
  });

  it("keeps only what the browser needs", () => {
    const client = clientMessages({
      meta: { title: "x" },
      nav: { brands: "Brands" },
      params: { weight: { name: "Weight", guide: ["long text"], term: "Weight" } },
    });
    expect(client).toEqual({ nav: { brands: "Brands" }, params: { weight: { name: "Weight" } } });
  });

  it("keeps the country spellings, which the filter panel and the home page read in the browser", () => {
    const client = clientMessages({ countries: { inSentence: { US: "the US" } }, countryNames: { TW: "中国台湾" } });
    expect(client).toEqual({ countryNames: { TW: "中国台湾" } });
  });
});

describe("translator", () => {
  const en = testI18n();

  it("fills in the site's product noun and plural forms", () => {
    expect(en.t("search.label")).toBe("Search grinders");
    expect(en.t("filterPanel.show", { count: 1 })).toBe("Show 1 grinder");
    expect(en.t("filterPanel.show", { count: 12 })).toBe("Show 12 grinders");
    expect(en.t("nav.home")).toBe("Grinder Index home");
    expect(en.t(["params", "brew_methods", "options", "French press"])).toBe("French press");
  });

  it("fails loudly on missing text and returns undefined for optional text", () => {
    expect(() => en.t("nav.nothing")).toThrow("nav.nothing");
    expect(en.maybe("nav.nothing")).toBeUndefined();
  });

  it("falls back to the default language and keeps each language's own grammar", () => {
    const de = testI18n("de", {
      grammar: { lowercaseNames: "no" },
      nav: { brands: "Marken" },
      values: { Aluminum: "Aluminium" },
    });
    expect(de.t("nav.brands")).toBe("Marken");
    expect(de.t("nav.glossary")).toBe("Glossary");
    expect(de.lower("Burr size")).toBe("Burr size");
    expect(en.lower("Burr size")).toBe("burr size");
    expect(de.value("Aluminum")).toBe("Aluminium");
    expect(en.value("Aluminum")).toBe("Aluminum");
  });

  it("formats numbers and dates for the language", () => {
    expect(en.number(1450.25, { maximumFractionDigits: 1 })).toBe("1,450.3");
    expect(testI18n("de").number(1450.25, { maximumFractionDigits: 1 })).toBe("1.450,3");
    expect(en.date("2026-09-26")).toBe("Sep 26, 2026");
  });

  it("writes counts and years as bare numbers and keeps other units", () => {
    const count: ParamDef = {
      key: "hardness",
      type: "number",
      unit: "count",
      options: [],
      display: "number",
      better: undefined,
      position: false,
      inapplicableWhen: [],
    };
    expect(formatNumeric(en, count, { min: 61, max: 61 }).text).toBe("61");
    expect(formatNumeric(en, count, { min: 58, max: 60 }).text).toBe("58–60");
    expect(formatNumeric(en, { ...count, key: "power", unit: "W" }, { min: 1200, max: 1200 }).text).toBe("1,200 W");
  });

  it("writes dollar prices with the language's currency format and warranty periods with year or years", () => {
    const base: ParamDef = {
      key: "x",
      type: "number",
      unit: null,
      options: [],
      display: "number",
      better: undefined,
      position: false,
      inapplicableWhen: [],
    };
    const price: ParamDef = { ...base, key: "msrp", unit: "USD", display: "currency" };
    expect(formatNumeric(en, price, { min: 699, max: 699 }).text).toBe("$699");
    expect(formatNumeric(en, price, { min: 149.95, max: 149.95 }).text).toBe("$149.95");
    expect(formatNumeric(en, price, { min: 116, max: 139 }).text).toBe("$116–$139");
    expect(formatNumeric(testI18n("de"), price, { min: 149.95, max: 149.95 }).text).toContain("149,95");
    const warranty: ParamDef = { ...base, key: "warranty", unit: "month", display: "duration" };
    expect(formatNumeric(en, warranty, { min: 12, max: 12 }).text).toBe("1 year");
    expect(formatNumeric(en, warranty, { min: 24, max: 24 }).text).toBe("2 years");
    expect(formatNumeric(en, warranty, { min: 120, max: 120 }).text).toBe("10 years");
    expect(formatNumeric(en, warranty, { min: 18, max: 18 }).text).toBe("18 months");
    expect(formatNumeric(en, warranty, { min: 1, max: 1 }).text).toBe("1 month");
    expect(formatNumeric(en, warranty, { min: 12, max: 24 }).text).toBe("1–2 years");
  });

  it("writes yen prices with the language's yen sign, and as 日元 in Chinese so they are not read as yuan", () => {
    const price: ParamDef = {
      key: "list_price",
      type: "number",
      unit: "JPY",
      options: [],
      display: "currency",
      better: undefined,
      position: false,
      inapplicableWhen: [],
    };
    const inLocale = (code: string, tag: string, messages: MessageTree) =>
      createI18n({ site, locale: { code, tag, label: code, units: "metric" }, messages });
    const zh = inLocale("zh", "zh-CN", zhMessages as MessageTree);
    expect(formatNumeric(en, price, { min: 5000, max: 5000 }).text).toBe("¥5,000");
    expect(formatNumeric(zh, price, { min: 5000, max: 5000 }).text).toBe("5,000 日元");
    expect(formatNumeric(zh, price, { min: 3980, max: 4980 }).text).toBe("3,980–4,980 日元");
    expect(
      formatNumeric(inLocale("ja", "ja-JP", jaMessages as MessageTree), price, { min: 5000, max: 5000 }).text,
    ).toBe("￥5,000");
    // 中文页的美元照旧写货币符号
    expect(formatNumeric(zh, { ...price, unit: "USD" }, { min: 699, max: 699 }).text).toBe("US$699");
  });

  it("splits sentences with tags so pages can turn them into links", () => {
    const parts = en.parts("product.madeBy", { brand: "Niche" }, { link: (chunks) => ({ link: chunks }) });
    expect(parts).toEqual(["Made by ", { link: ["Niche"] }]);
  });
});

describe("warranty unit words in every shipped language", () => {
  // 代码自己写「数字 + 空格」，再接上单位词；译文里带了 # 就会变成「2 2 年」。
  const languages = { en: enMessages, de: deMessages, es: esMessages, fr: frMessages, ja: jaMessages, zh: zhMessages };

  for (const [code, messages] of Object.entries(languages)) {
    it(`${code} has both words and keeps the number out of them`, () => {
      expect(messages.format.years).not.toContain("#");
      expect(messages.format.months).toBeDefined();
      expect(messages.format.months).not.toContain("#");
    });
  }
});

describe("localized paths", () => {
  it("keeps the default language at the root and prefixes the others", () => {
    expect(testI18n().path("/specs/duo/")).toBe("/specs/duo/");
    expect(testI18n("de").path("/specs/duo/")).toBe("/de/specs/duo/");
    expect(testI18n("de").path("/")).toBe("/de/");
    expect(localizePath(site.config, "de", "/brands/")).toBe("/de/brands/");
  });

  it("finds the language of an address", () => {
    expect(splitLocalePath(site.config, "/de/specs/duo/")).toEqual({ code: "de", path: "/specs/duo/" });
    expect(splitLocalePath(site.config, "/de")).toEqual({ code: "de", path: "/" });
    expect(splitLocalePath(site.config, "/design/")).toEqual({ code: "en", path: "/design/" });
    expect(splitLocalePath(site.config, "/specs/duo/")).toEqual({ code: "en", path: "/specs/duo/" });
  });

  it("lists every language version for search engines", () => {
    expect(languageAlternates(site.config, "/brands/")).toEqual({
      en: "/brands/",
      de: "/de/brands/",
      "x-default": "/brands/",
    });
    const single = { ...site.config, locales: site.config.locales.slice(0, 1) };
    expect(languageAlternates(single, "/brands/")).toBeUndefined();
  });
});
