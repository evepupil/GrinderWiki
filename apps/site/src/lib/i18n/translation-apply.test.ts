import { describe, expect, it } from "vitest";
import type { MessageTree } from "@/lib/site/schema";
import { applyTranslation, orderLike, type ApplyInput } from "./translation-apply";
import { fingerprint } from "./translation-sources";
import type { ValuePhrase } from "./value-phrases";

const templateSource: MessageTree = {
  nav: { brands: "Brands", home: "{site} home" },
  format: { listSeparator: ", " },
  count: "{count, plural, one {# {nounOne}} other {# {nounOther}}}",
  units: { mm: "mm" },
};
const siteSource: MessageTree = { params: { weight: { name: "Weight", description: "Weight of the grinder body." } } };

function input(overrides: Partial<ApplyInput>): ApplyInput {
  return {
    lane: "ui",
    tag: "zh-CN",
    source: templateSource,
    known: templateSource,
    current: {},
    ledger: {},
    result: {},
    phrases: [],
    ...overrides,
  };
}

describe("applyTranslation for interface and site text", () => {
  it("merges a good draft into the current translation, in the order of the original", () => {
    const outcome = applyTranslation(
      input({
        current: { nav: { home: "{site} 首页" } },
        result: {
          units: { mm: "mm", rpm: "rpm" },
          count: "{count, plural, other {# 款{nounOther}}}",
          nav: { brands: "品牌" },
        },
      }),
    );
    expect(outcome.problems).toEqual([]);
    expect(outcome.ok).toBe(true);
    // 新写了 4 处：单位两项、数量句、品牌；首页一句原来就有。
    expect(outcome.changed).toBe(4);
    expect(outcome.stillMissing).toBe(1);
    expect(Object.keys(outcome.merged)).toEqual(["nav", "count", "units"]);
    expect(Object.keys(outcome.merged["nav"] as MessageTree)).toEqual(["brands", "home"]);
  });

  it("refuses a draft with a broken sentence and leaves nothing to write", () => {
    const outcome = applyTranslation(
      input({ result: { nav: { home: "{网站} 首页" }, count: "{count, plural, one {# 款}}" } }),
    );
    expect(outcome.ok).toBe(false);
    expect(outcome.merged).toEqual({});
    expect(outcome.problems).toEqual([
      "nav.home：原文没有变量 {网站}，变量名不要翻译",
      "count：句式写坏了（选择句、单复数句要有 other 一项）",
    ]);
  });

  it("refuses keys the original does not have and a values group", () => {
    expect(applyTranslation(input({ result: { nav: { cart: "购物车" } } })).problems).toEqual([
      "nav.cart：原文没有这个键（拼错了，或者原文已经删掉）",
    ]);
    expect(applyTranslation(input({ result: { values: { Wood: "木" } } })).problems).toEqual([
      "values 组不在这一路写：数据原话有专门的一路",
    ]);
    expect(applyTranslation(input({ result: ["not", "an", "object"] })).problems).toEqual([
      "交来的不是一个 JSON 对象（最外层要写成 { … }）",
    ]);
  });

  it("warns about long sentences copied from the English and about empty ones", () => {
    const outcome = applyTranslation(
      input({
        source: siteSource,
        known: siteSource,
        result: { params: { weight: { name: "Weight", description: "Weight of the grinder body." } } },
      }),
    );
    // 「Weight」很短，照抄不提醒；整句描述照抄要提醒。
    expect(outcome.warnings).toEqual(["params.weight.description：和英语原文一模一样，像是没翻"]);
    const empty = applyTranslation(input({ result: { nav: { brands: " " } } }));
    expect(empty.warnings).toEqual(["nav.brands：是空的"]);
  });

  it("lets a site translation rewrite a template sentence", () => {
    const known = { ...templateSource, ...siteSource };
    const outcome = applyTranslation(
      input({
        lane: "site",
        source: siteSource,
        known,
        result: { params: { weight: { name: "重量", description: "机身重量。" } }, nav: { home: "{site} 首页" } },
      }),
    );
    expect(outcome.problems).toEqual([]);
    expect(Object.keys(outcome.merged)).toEqual(["params", "nav"]);
  });

  it("records which original each delivered sentence was translated from, and nothing for the rest", () => {
    const outcome = applyTranslation(
      input({
        current: { nav: { home: "{site} 首页" } },
        result: { nav: { brands: "品牌" }, units: { mm: "mm", rpm: "rpm" } },
      }),
    );
    // 首页那句原来就有、这次没交，来源记录里没有；单位是各语言自己定的，也不记。
    expect(outcome.sources).toEqual({ nav: { brands: fingerprint("Brands") } });
  });

  it("refreshes the record when a stale sentence is translated again", () => {
    const outcome = applyTranslation(
      input({
        current: { nav: { brands: "品牌", home: "{site} 首页" } },
        ledger: { nav: { brands: "outdated", home: fingerprint("{site} home") } },
        result: { nav: { brands: "品牌" } },
      }),
    );
    expect(outcome.sources).toEqual({ nav: { brands: fingerprint("Brands"), home: fingerprint("{site} home") } });
  });

  it("does not record a template sentence a site translation rewrites", () => {
    const outcome = applyTranslation(
      input({
        lane: "site",
        source: siteSource,
        known: { ...templateSource, ...siteSource },
        result: { params: { weight: { name: "重量", description: "机身重量。" } }, nav: { home: "{site} 首页" } },
      }),
    );
    expect(Object.keys(outcome.sources)).toEqual(["params"]);
  });

  it("leaves the record as it was when the draft is refused", () => {
    const ledger = { nav: { brands: fingerprint("Brands") } };
    const outcome = applyTranslation(input({ ledger, result: { nav: { home: "{网站} 首页" } } }));
    expect(outcome.ok).toBe(false);
    expect(outcome.sources).toEqual(ledger);
  });
});

describe("applyTranslation for data phrases", () => {
  const phrases: ValuePhrase[] = [
    { value: "Ceramic", parameter: "burr_material", products: 3 },
    { value: "Hardened steel (62 HRC)", parameter: "burr_material", products: 1 },
    { value: "Wood", parameter: "body_material", products: 2 },
  ];
  const current: MessageTree = { params: { weight: { name: "重量" } }, values: { Wood: "木" } };

  it("adds translations to the values group, sorted, and counts what is left", () => {
    const outcome = applyTranslation(
      input({
        lane: "values",
        current,
        phrases,
        result: { Ceramic: "陶瓷", "Hardened steel (62 HRC)": "淬火钢 (62 HRC)" },
      }),
    );
    expect(outcome.problems).toEqual([]);
    expect(outcome.changed).toBe(2);
    expect(outcome.stillMissing).toBe(0);
    expect(Object.keys(outcome.merged["values"] as MessageTree)).toEqual([
      "Ceramic",
      "Hardened steel (62 HRC)",
      "Wood",
    ]);
    expect(outcome.merged["params"]).toEqual(current["params"]);
    // 数据原话的键就是原话本身，不记来源。
    expect(outcome.sources).toEqual({});
  });

  it("overwrites an earlier translation when a reviewer asks for a change", () => {
    const outcome = applyTranslation(input({ lane: "values", current, phrases, result: { Wood: "木质" } }));
    expect((outcome.merged["values"] as MessageTree)["Wood"]).toBe("木质");
    expect(outcome.changed).toBe(1);
    expect(outcome.stillMissing).toBe(2);
  });

  it("refuses phrases the data does not contain, non-text and empty translations", () => {
    const outcome = applyTranslation(
      input({ lane: "values", current, phrases, result: { Plastic: "塑料", Ceramic: "", Wood: ["木"] } }),
    );
    expect(outcome.ok).toBe(false);
    expect(outcome.problems).toEqual([
      "「Plastic」不是数据里的原话（键要一字不改地照抄原话）",
      "「Ceramic」的译文是空的",
      "「Wood」的译文要写成一句话",
    ]);
  });

  it("warns when a number of the original phrase disappears, but not when only the separator changes", () => {
    const outcome = applyTranslation(
      input({
        lane: "values",
        phrases: [
          { value: "Hardened steel (62 HRC)", parameter: "burr_material", products: 1 },
          { value: "15 µm per click, 12.5 µm fine", parameter: "adjustment_resolution", products: 1 },
        ],
        result: { "Hardened steel (62 HRC)": "淬火钢", "15 µm per click, 12.5 µm fine": "每格 15 µm，精调 12,5 µm" },
      }),
    );
    expect(outcome.warnings).toEqual(["「Hardened steel (62 HRC)」里的数字 62 在译文里不见了，确认是不是有意的"]);
  });
});

describe("orderLike", () => {
  it("follows the original order and keeps keys the original does not have after it", () => {
    const ordered = orderLike(
      { a: "1", b: { x: "1", y: "2" }, c: "3" },
      { extra: "e", c: "C", b: { y: "Y", z: "Z", x: "X" }, a: "A" },
    );
    expect(JSON.stringify(ordered)).toBe('{"a":"A","b":{"x":"X","y":"Y","z":"Z"},"c":"C","extra":"e"}');
  });
});
