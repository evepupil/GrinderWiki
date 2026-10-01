import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { findProjectRoot } from "../site-config.js";
import type { BriefContext } from "./brief.js";
import { createLayout } from "./layout.js";
import { recordLane } from "./ledger.js";
import { loadProfile } from "./profile.js";
import { dispatchReview, isJudgedIssue, parseReport, planReview, sendFixes, type JudgedIssue } from "./review.js";
import { fakeFleet, temporaryDirectory, worker } from "./test-support.js";

// 取自上次德语复核的真实回报：第一段写的是文件路径，末尾跟着一段自由发挥的话。
const OLD_STYLE = [
  "标题：多语言：复核德语翻译",
  "最新回报：",
  "【VERDICT】",
  "fail**",
  "",
  "【ISSUES】",
  "1. apps/site/src/locales/de.json | meta.brands.title | „Marken für {nounTitleOne}“ | 单数不通 | 改为 „Marken für {nounTitle}”",
  "11. sites/grinders/locales/de.json | phrases.subtitle | „…electric {elektrische Kaffeemühle}…” | 小写起句 | electric 分支改为 „Elektrische Kaffeemühle”",
  "16. .fleet/translations/de-values.json | 含 „microns” 的 13 条原文 | „10 microns pro Klick” | 英语 microns 留在德语里 | microns 统一改为 µm",
  "",
  "没看完：三对 JSON 已逐条对照完毕；另有几处拿不准判为可接受未报。",
].join("\n");

const NEW_STYLE = [
  "最新回报：",
  "【VERDICT】",
  "fail",
  "【ISSUES】",
  "- ui | nav.home | 主页 | 和别处说法不一致 | 首页",
  "- values | Ceramic | 陶器 | 材料应为陶瓷 | 陶瓷 | 或者写「陶瓷刀盘」",
  "- site | params.weight.name | 重量 | 只有四段，少了建议",
  "【SELF_REPORT】",
  "已逐条对照",
].join("\n");

describe("parseReport", () => {
  it("reads numbered lines whose first cell is a file path, and keeps the trailing remark for people", () => {
    const report = parseReport(OLD_STYLE);
    expect(report.verdict).toBe("fail");
    expect(report.issues.map((issue) => [issue.lane, issue.key])).toEqual([
      ["ui", "meta.brands.title"],
      ["site", "phrases.subtitle"],
      ["values", "含 „microns” 的 13 条原文"],
    ]);
    expect(report.issues[0]).toMatchObject({
      current: "„Marken für {nounTitleOne}“",
      suggestion: "改为 „Marken für {nounTitle}”",
    });
    expect(report.unparsed).toEqual(["没看完：三对 JSON 已逐条对照完毕；另有几处拿不准判为可接受未报。"]);
  });

  it("reads bullet lines with a lane name, joins extra cells into the suggestion and stops at the next section", () => {
    const report = parseReport(NEW_STYLE);
    expect(report.issues).toEqual([
      { lane: "ui", key: "nav.home", current: "主页", problem: "和别处说法不一致", suggestion: "首页" },
      {
        lane: "values",
        key: "Ceramic",
        current: "陶器",
        problem: "材料应为陶瓷",
        suggestion: "陶瓷 | 或者写「陶瓷刀盘」",
      },
    ]);
    // 只有四段的那行不认，留给人看；「已逐条对照」属于下一段，不算。
    expect(report.unparsed).toEqual(["- site | params.weight.name | 重量 | 只有四段，少了建议"]);
  });

  it("reports a clean pass with no issues", () => {
    expect(parseReport("最新回报：\n【VERDICT】\npass\n")).toEqual({ verdict: "pass", issues: [], unparsed: [] });
    expect(parseReport("").verdict).toBeUndefined();
  });
});

describe("isJudgedIssue", () => {
  it("accepts an issue with locale and lane and rejects a malformed one", () => {
    const issue = { locale: "zh", lane: "ui", key: "a", current: "b", problem: "c", suggestion: "d" };
    expect(isJudgedIssue(issue)).toBe(true);
    expect(isJudgedIssue({ ...issue, lane: "other" })).toBe(false);
    expect(isJudgedIssue({ ...issue, suggestion: 3 })).toBe(false);
    expect(isJudgedIssue(null)).toBe(false);
  });
});

function setup() {
  const projectRoot = findProjectRoot();
  const root = temporaryDirectory();
  const layout = createLayout(root, "demo");
  const briefContext: BriefContext = {
    projectRoot,
    siteId: "demo",
    siteName: "Demo Wiki",
    profile: loadProfile(projectRoot, "zh"),
    notes: { about: null, terms: {}, notes: {} },
  };
  const templateLocalesDirectory = path.join(root, "apps", "site", "src", "locales");
  const siteLocalesDirectory = path.join(root, "sites", "demo", "locales");
  mkdirSync(templateLocalesDirectory, { recursive: true });
  mkdirSync(siteLocalesDirectory, { recursive: true });
  const site = { siteId: "demo", defaultLocale: "en", templateLocalesDirectory, siteLocalesDirectory };
  return { root, layout, briefContext, site };
}

describe("planReview", () => {
  it("pairs each translated file with its original and turns the values group into a table", () => {
    const { layout, briefContext, site } = setup();
    writeFileSync(path.join(site.templateLocalesDirectory, "en.json"), "{}");
    writeFileSync(path.join(site.templateLocalesDirectory, "zh.json"), "{}");
    writeFileSync(path.join(site.siteLocalesDirectory, "en.json"), "{}");
    writeFileSync(
      path.join(site.siteLocalesDirectory, "zh.json"),
      JSON.stringify({ params: {}, values: { Wood: "木", Ceramic: "陶瓷" } }),
    );
    const plan = planReview(site, layout, briefContext, "zh", ["ui", "site", "values"]);
    expect(plan.lanes).toEqual(["ui", "site", "values"]);
    expect(plan.skipped).toEqual([]);
    const table: unknown = JSON.parse(readFileSync(layout.reviewValuesFile("zh"), "utf8"));
    expect(table).toEqual([
      { original: "Wood", translation: "木" },
      { original: "Ceramic", translation: "陶瓷" },
    ]);
    expect(readFileSync(plan.briefFile, "utf8")).toContain("数据原话（路：values）");
  });

  it("says which lanes cannot be reviewed yet", () => {
    const { layout, briefContext, site } = setup();
    writeFileSync(path.join(site.templateLocalesDirectory, "en.json"), "{}");
    writeFileSync(path.join(site.templateLocalesDirectory, "zh.json"), "{}");
    const plan = planReview(site, layout, briefContext, "zh", ["ui", "site", "values"]);
    expect(plan.lanes).toEqual(["ui"]);
    expect(plan.skipped.map((item) => item.lane)).toEqual(["site", "values"]);
  });
});

describe("planReview for a top-up", () => {
  function withTable(resultKeys: Record<string, string> | undefined) {
    const { layout, briefContext, site } = setup();
    writeFileSync(path.join(site.siteLocalesDirectory, "en.json"), "{}");
    writeFileSync(
      path.join(site.siteLocalesDirectory, "zh.json"),
      JSON.stringify({ values: { Wood: "木", Ceramic: "陶瓷", Plastic: "塑料" } }),
    );
    if (resultKeys !== undefined) {
      mkdirSync(layout.workDirectory("zh"), { recursive: true });
      writeFileSync(layout.resultFile("zh", "values"), JSON.stringify(resultKeys));
    }
    const plan = planReview(site, layout, briefContext, "zh", ["values"]);
    const table: unknown = JSON.parse(readFileSync(layout.reviewValuesFile("zh"), "utf8"));
    return { table, brief: readFileSync(plan.briefFile, "utf8") };
  }

  it("marks which data phrases are new when only some were translated this round, and tells the reviewer to pick on those", () => {
    const { table, brief } = withTable({ Plastic: "塑料" });
    expect(table).toEqual([
      { original: "Wood", translation: "木", new: false },
      { original: "Ceramic", translation: "陶瓷", new: false },
      { original: "Plastic", translation: "塑料", new: true },
    ]);
    expect(brief).toContain("只挑 new 为 true 的 1 项；其余 2 项以前复核过");
  });

  it("reviews everything when all of it was translated this round or there is no record of a round", () => {
    const all = withTable({ Wood: "木", Ceramic: "陶瓷", Plastic: "塑料" });
    expect(all.table).toEqual([
      { original: "Wood", translation: "木" },
      { original: "Ceramic", translation: "陶瓷" },
      { original: "Plastic", translation: "塑料" },
    ]);
    expect(all.brief).not.toContain("只挑 new");
    expect(withTable(undefined).brief).not.toContain("只挑 new");
  });
});

describe("dispatchReview", () => {
  it("dispatches a reviewer and records it, but not twice while one is running", () => {
    const { root, layout, briefContext, site } = setup();
    writeFileSync(path.join(site.templateLocalesDirectory, "en.json"), "{}");
    writeFileSync(path.join(site.templateLocalesDirectory, "zh.json"), "{}");
    const plan = planReview(site, layout, briefContext, "zh", ["ui"]);
    const fleet = fakeFleet();
    const input = {
      projectRoot: root,
      layout,
      fleet,
      locale: "zh",
      plan,
      pool: "dsf",
      timeoutMinutes: 40,
      now: () => new Date("2026-10-01T00:00:00Z"),
    };
    expect(dispatchReview(input)).toEqual({ id: "wa0001" });
    expect(fleet.dispatched[0]).toMatchObject({ role: "reviewer", pool: "dsf", timeoutMinutes: 40 });
    fleet.rows = [worker("wa0001", "工作中")];
    expect(dispatchReview(input)).toEqual({ reason: "上一个复核 wa0001 还在跑" });
    expect(dispatchReview({ ...input, plan: { ...plan, lanes: [] } })).toEqual({ reason: "没有可复核的文件" });
  });
});

describe("parallel reviews", () => {
  it("lets reviews of different lanes run side by side, each with its own brief", () => {
    const { root, layout, briefContext, site } = setup();
    writeFileSync(path.join(site.siteLocalesDirectory, "en.json"), "{}");
    writeFileSync(path.join(site.siteLocalesDirectory, "zh.json"), JSON.stringify({ values: { Wood: "木" } }));
    const siteReview = planReview(site, layout, briefContext, "zh", ["site"]);
    const valuesReview = planReview(site, layout, briefContext, "zh", ["values"]);
    expect(siteReview.briefFile).not.toBe(valuesReview.briefFile);
    const fleet = fakeFleet();
    const common = {
      projectRoot: root,
      layout,
      fleet,
      locale: "zh",
      pool: undefined,
      timeoutMinutes: 40,
      now: () => new Date("2026-10-01T00:00:00Z"),
    };
    expect(dispatchReview({ ...common, plan: siteReview })).toEqual({ id: "wa0001" });
    fleet.rows = [worker("wa0001", "工作中")];
    expect(dispatchReview({ ...common, plan: valuesReview })).toEqual({ id: "wa0002" });
    // 同一组路上一个还在跑，才不重派。
    expect(dispatchReview({ ...common, plan: siteReview })).toEqual({ reason: "上一个复核 wa0001 还在跑" });
  });
});

describe("sendFixes", () => {
  const issue = (lane: JudgedIssue["lane"], key: string): JudgedIssue => ({
    locale: "zh",
    lane,
    key,
    current: "旧",
    problem: "问题",
    suggestion: "新",
  });

  it("groups the issues by language and lane and sends each group back to the worker who translated it", () => {
    const { layout, briefContext } = setup();
    const at = "2026-10-01T00:00:00.000Z";
    recordLane(layout, { id: "wa0001", locale: "zh", kind: "ui", lanes: ["ui"], title: "ui", brief: "b", at });
    recordLane(layout, { id: "wa0002", locale: "zh", kind: "site", lanes: ["site"], title: "site", brief: "b", at });
    const fleet = fakeFleet();
    fleet.rows = [worker("wa0001", "已完成"), worker("wa0002", "工作中")];
    const results = sendFixes(
      layout,
      fleet,
      () => briefContext,
      [
        issue("ui", "nav.home"),
        issue("ui", "nav.brands"),
        issue("site", "params.weight.name"),
        issue("values", "Wood"),
      ],
      "1",
    );
    expect(results.map((item) => [item.lane, item.count, item.result])).toEqual([
      ["ui", 2, "sent"],
      ["site", 1, "running"],
      ["values", 1, "no-worker"],
    ]);
    expect(fleet.sent).toHaveLength(1);
    expect(fleet.sent[0]?.id).toBe("wa0001");
    const message = readFileSync(fleet.sent[0]?.promptFile ?? "", "utf8");
    expect(message).toContain("键 `nav.home`");
    expect(message).toContain("键 `nav.brands`");
  });

  it("reports a failed send instead of pretending", () => {
    const { layout, briefContext } = setup();
    recordLane(layout, {
      id: "wa0001",
      locale: "zh",
      kind: "ui",
      lanes: ["ui"],
      title: "ui",
      brief: "b",
      at: "2026-10-01T00:00:00.000Z",
    });
    const fleet = fakeFleet();
    fleet.sendResult = { ok: false, output: "会话已过期\n详情…" };
    const [result] = sendFixes(layout, fleet, () => briefContext, [issue("ui", "nav.home")], "1");
    expect(result).toMatchObject({ result: "failed", detail: "wa0001 发送失败：会话已过期" });
  });
});
