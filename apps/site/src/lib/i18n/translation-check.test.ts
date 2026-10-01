import { describe, expect, it } from "vitest";
import { checkTranslation } from "./translation-check";

const source = {
  nav: { brands: "Brands", home: "{site} home" },
  filterPanel: { show: "Show {count, plural, one {# {nounOne}} other {# {nounOther}}}" },
  product: { madeBy: "Made by <link>{brand}</link>" },
  phrases: { suffix: "{shape, select, flat {flat burrs} conical {conical burrs} other {burrs}}" },
  params: { weight: { name: "Weight", guide: ["One.", "Two."] } },
  values: { Aluminum: "Aluminum" },
  countries: { inSentence: { US: "the United States" } },
  units: { mm: "mm" },
};

describe("checkTranslation", () => {
  it("passes a faithful translation and lists what is still missing", () => {
    const report = checkTranslation(
      {
        ...source,
      },
      {
        nav: { brands: "Marken" },
        filterPanel: { show: "{count, plural, one {# {nounOne} anzeigen} other {# {nounOther} anzeigen}}" },
        phrases: { suffix: "{shape, select, flat {Flachmahlscheiben} other {Mahlscheiben}}" },
        params: { weight: { name: "Gewicht", guide: ["Eins."] } },
        values: { Aluminum: "Aluminium", "anything goes": "…" },
        countries: { inSentence: { US: "den USA", CH: "der Schweiz" } },
        units: { rpm: "U/min" },
      },
      "de-DE",
    );
    expect(report.problems).toEqual([]);
    expect(report.missing).toEqual(["nav.home", "product.madeBy"]);
    expect(report.missingPaths).toEqual([
      ["nav", "home"],
      ["product", "madeBy"],
    ]);
  });

  it("does not count a free-form group as missing when the language leaves the whole group out", () => {
    // 中文不需要国家名的句中写法，整个 countries 组都不写。
    const report = checkTranslation(source, { nav: { brands: "品牌", home: "{site} 首页" } }, "zh-CN");
    expect(report.missing).toEqual([
      "filterPanel.show",
      "product.madeBy",
      "phrases.suffix",
      "params.weight.name",
      "params.weight.guide",
    ]);
    expect(
      report.missing.some((key) => key.startsWith("countries") || key.startsWith("units") || key.startsWith("values")),
    ).toBe(false);
  });

  it("lets a language add country spellings the original does not have", () => {
    const report = checkTranslation(source, { countryNames: { TW: "中国台湾" } }, "zh-CN");
    expect(report.problems).toEqual([]);
    expect(report.missing.some((key) => key.startsWith("countryNames"))).toBe(false);
  });

  it("keeps the path segments apart when a key itself contains a dot", () => {
    const report = checkTranslation({ filters: { weight: { options: { "0.5-2": "0.5–2 kg" } } } }, {}, "de-DE");
    expect(report.missing).toEqual(["filters.weight.options.0.5-2"]);
    expect(report.missingPaths).toEqual([["filters", "weight", "options", "0.5-2"]]);
  });

  it("catches translated variable, tag and option names, missing other, broken syntax and stray keys", () => {
    const report = checkTranslation(
      source,
      {
        nav: { brands: "{marke}", home: "Accueil {site" },
        filterPanel: { show: "{count, plural, one {# produit}}" },
        product: { madeBy: "Fabriqué par <lien>{brand}</lien>" },
        phrases: { suffix: "{shape, select, plat {plates} other {meules}}" },
        params: { weight: { name: ["Poids"] as unknown as string, guide: "Un." as unknown as string[] } },
        extra: { key: "?" },
      },
      "fr-FR",
    );
    expect(report.problems).toEqual([
      "nav.brands：原文没有变量 {marke}，变量名不要翻译",
      expect.stringContaining("nav.home：句式写坏了"),
      "filterPanel.show：句式写坏了（选择句、单复数句要有 other 一项）",
      "product.madeBy：原文没有标签 <lien>，标签名不要翻译",
      "phrases.suffix：{shape} 的选项「plat」原文没有，选项值不要翻译",
      "params.weight.name：原文是一句话，这里要写成一句话",
      "params.weight.guide：原文是几段话，这里要写成几段话的列表",
      "extra：原文没有这个键（拼错了，或者原文已经删掉）",
    ]);
  });

  it("lets a site translation rewrite template sentences, checked against the template original", () => {
    const template = { meta: { country: { title: "{nounTitle} from {country}" } } };
    const site = { params: { weight: { name: "Weight" } } };
    const known = { ...template, ...site };
    const rewritten = { params: { weight: { name: "Poids" } }, meta: { country: { title: "Moulins {country}" } } };
    expect(checkTranslation(site, rewritten, "fr-FR", known)).toEqual({ problems: [], missing: [], missingPaths: [] });
    const broken = { ...rewritten, meta: { country: { title: "Moulins {pays}" } } };
    expect(checkTranslation(site, broken, "fr-FR", known).problems).toEqual([
      "meta.country.title：原文没有变量 {pays}，变量名不要翻译",
    ]);
  });
});
