import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { createLayout } from "../translate/layout.js";
import { readLanes, readOutcomes, recordLane } from "../translate/ledger.js";
import {
  argAfter,
  exampleProject,
  fakeFleet,
  fakeRunner,
  worker,
  type ExtraLocale,
  type FakeFleet,
  type RecordedCall,
} from "../translate/test-support.js";
import { parseTranslateOptions, runTranslate, type TranslateDeps } from "./translate.js";

describe("parseTranslateOptions", () => {
  it("reads the flags in pairs", () => {
    expect(
      parseTranslateOptions(["--site", "demo", "--locale", "zh", "--timeout", "45", "--seconds", "30"]),
    ).toMatchObject({
      site: "demo",
      locale: "zh",
      timeout: 45,
      seconds: 30,
    });
  });

  it("refuses unknown flags, a flag without a value and a non-positive number", () => {
    expect(() => parseTranslateOptions(["--colour", "red"])).toThrow("不认识的参数：--colour");
    expect(() => parseTranslateOptions(["--site"])).toThrow("--site 后面要跟一个值");
    expect(() => parseTranslateOptions(["--site", "--locale"])).toThrow("--site 后面要跟一个值");
    expect(() => parseTranslateOptions(["site", "demo"])).toThrow("不认识的参数：site");
    expect(() => parseTranslateOptions(["--timeout", "0"])).toThrow("--timeout 后面要跟一个正数");
  });
});

// ---- 整个流程：拆活、派活、验收、退回、复核、返工 ----

const GAP = {
  site: "example",
  locales: [
    {
      locale: "zh",
      tag: "zh-CN",
      ui: {
        label: "模板界面文字",
        file: "apps/site/src/locales/zh.json",
        exists: false,
        problems: [],
        missing: ["nav.brands", "nav.home"],
        missingPaths: [
          ["nav", "brands"],
          ["nav", "home"],
        ],
        stale: [],
        stalePaths: [],
        unrecorded: 0,
      },
      site: {
        label: "站点文字",
        file: "x",
        exists: false,
        problems: [],
        missing: [],
        missingPaths: [],
        stale: [],
        stalePaths: [],
        unrecorded: 0,
      },
      values: null,
      countries: null,
      dataNote: "测试里没有导出数据",
    },
  ],
};

const APPLY_OK =
  '{"ok":true,"problems":[],"warnings":[],"changed":2,"stillMissing":0,"written":"apps/site/src/locales/zh.json"}';
const applyFailed = (problem: string) =>
  `{"ok":false,"problems":["${problem}"],"warnings":[],"changed":0,"stillMissing":0,"written":null}`;

/** extraLocales：站点配置里多开的语言（样例站只开了英语）；体检对每种多开的语言都报和中文一样的缺口。 */
function harness(applyResponses: string[], extraLocales: readonly ExtraLocale[] = []) {
  const root = exampleProject(extraLocales);
  const lines: string[] = [];
  const fleet: FakeFleet = fakeFleet();
  const { run, calls } = fakeRunner((call: RecordedCall) => {
    const json = argAfter(call.args, "--json");
    if (call.args.includes("apps/site/scripts/check-translations.ts") && json !== undefined) {
      const [first] = GAP.locales;
      const others = extraLocales
        .filter((item) => item.code !== first?.locale)
        .map((item) => ({ ...first, locale: item.code, tag: item.tag }));
      writeFileSync(json, JSON.stringify({ ...GAP, locales: [...GAP.locales, ...others] }));
      return { ok: true, output: "" };
    }
    if (call.args.includes("apps/site/scripts/apply-translation.ts")) {
      return { ok: true, output: applyResponses.shift() ?? APPLY_OK };
    }
    return { ok: true, output: "命令输出" };
  });
  let clock = Date.UTC(2026, 9, 1, 0, 0, 0);
  const deps: TranslateDeps = {
    run,
    fleet,
    now: () => new Date((clock += 1000)),
    out: (line) => lines.push(line),
  };
  const translate = (...args: string[]) => runTranslate(args, () => deps, root);
  return { root, lines, fleet, calls, translate, layout: createLayout(root, "example") };
}

describe("translate commands", () => {
  it("plans without dispatching: writes the brief and says how much there is to translate", () => {
    const { lines, fleet, layout, translate } = harness([]);
    expect(translate("plan", "--site", "example", "--locale", "zh", "--lane", "ui")).toBe(0);
    expect(lines).toEqual(["  模板界面文字：2 处要翻，任务书 .fleet/translate/example/zh/ui.brief.md"]);
    expect(fleet.dispatched).toEqual([]);
    expect(readFileSync(layout.briefFile("zh", "ui"), "utf8")).toContain("简体中文");
  });

  it("dispatches the lane and records the worker; site text needs the language to be listed in the site config", () => {
    const { lines, fleet, layout, translate } = harness([]);
    expect(translate("dispatch", "--site", "example", "--locale", "zh", "--lane", "ui", "--pool", "luna")).toBe(0);
    expect(lines).toEqual(["  wa0001  模板界面文字"]);
    expect(fleet.dispatched[0]).toMatchObject({
      role: "worker",
      pool: "luna",
      title: "翻译：模板界面文字（简体中文，example）",
    });
    expect(readFileSync(fleet.dispatched[0]?.promptFile ?? "", "utf8")).toContain("共 2 处");
    expect(readLanes(layout).map((record) => [record.id, record.kind])).toEqual([["wa0001", "ui"]]);
    expect(() => translate("dispatch", "--site", "example", "--locale", "zh", "--lane", "site")).toThrow(
      "site.json 里还没有语言「zh」",
    );
  });

  it("merges a finished worker's draft, records it, and shows it in the status", () => {
    const { lines, fleet, layout, translate } = harness([APPLY_OK]);
    translate("dispatch", "--site", "example", "--locale", "zh", "--lane", "ui");
    writeFileSync(layout.resultFile("zh", "ui"), "{}");
    fleet.rows = [worker("wa0001", "已完成")];
    lines.length = 0;
    expect(translate("watch", "--site", "example", "--seconds", "100")).toBe(0);
    expect(lines.join("\n")).toContain("已并入 apps/site/src/locales/zh.json：新写或改动 2 处，还没翻 0 处");
    expect(readOutcomes(layout)).toHaveLength(1);
    lines.length = 0;
    translate("status", "--site", "example");
    expect(lines[0]).toContain("已并入（新写或改动 2 处，还没翻 0 处）");
    // 同一次结束不会处理两遍。
    lines.length = 0;
    translate("watch", "--site", "example", "--seconds", "100");
    expect(lines).toEqual(["账上没有在跑的了"]);
    expect(readOutcomes(layout)).toHaveLength(1);
  });

  it("sends the problems back to the worker when the draft fails, at most twice", () => {
    const { lines, fleet, layout, translate } = harness([
      applyFailed("nav.home：句式写坏了"),
      applyFailed("nav.home：句式写坏了"),
      applyFailed("nav.home：句式写坏了"),
    ]);
    translate("dispatch", "--site", "example", "--locale", "zh", "--lane", "ui");
    writeFileSync(layout.resultFile("zh", "ui"), "{}");
    for (const duration of ["1分00秒", "2分00秒", "3分00秒"]) {
      fleet.rows = [worker("wa0001", "已完成", duration)];
      translate("watch", "--site", "example", "--seconds", "100");
    }
    expect(fleet.sent).toHaveLength(2);
    expect(readFileSync(fleet.sent[0]?.promptFile ?? "", "utf8")).toContain("- nav.home：句式写坏了");
    expect(lines.join("\n")).toContain("已把问题发回 wa0001，等它改完");
    expect(lines.join("\n")).toContain("已经发回改过 2 次还没过，主会话看一下");
    expect(readOutcomes(layout).map((outcome) => outcome.ok)).toEqual([false, false, false]);
  });

  it("does not send anything back when the worker simply never handed in a draft", () => {
    const { lines, fleet, translate } = harness([]);
    translate("dispatch", "--site", "example", "--locale", "zh", "--lane", "ui");
    fleet.rows = [worker("wa0001", "失败")];
    translate("watch", "--site", "example", "--seconds", "100");
    expect(lines.join("\n")).toContain("苦工还没交稿");
    expect(fleet.sent).toEqual([]);
  });

  it("verifies a draft in dry-run mode and says pass or fail", () => {
    const { lines, layout, translate, calls } = harness([applyFailed("count：缺 other"), APPLY_OK]);
    mkdirSync(layout.workDirectory("zh"), { recursive: true });
    writeFileSync(layout.resultFile("zh", "ui"), "{}");
    expect(translate("verify", "--site", "example", "--locale", "zh", "--lane", "ui")).toBe(1);
    expect(lines).toEqual(["  ✗ count：缺 other", "不通过：1 处要改，改完再运行这条命令"]);
    lines.length = 0;
    expect(translate("verify", "--site", "example", "--locale", "zh", "--lane", "ui")).toBe(0);
    expect(lines[0]).toBe("通过：新写或改动 2 处，合并后还没翻 0 处");
    expect(calls.filter((call) => call.args.includes("--dry-run"))).toHaveLength(2);
    expect(readOutcomes(layout)).toEqual([]);
  });

  it("reads a review's issues into a list to edit, then sends the kept ones back to the translator", () => {
    const { lines, fleet, layout, translate } = harness([]);
    translate("dispatch", "--site", "example", "--locale", "zh", "--lane", "ui");
    recordLane(layout, {
      id: "wrev01",
      locale: "zh",
      kind: "review",
      lanes: ["ui"],
      title: "翻译复核",
      brief: "b",
      at: "2026-10-01T00:10:00.000Z",
    });
    fleet.shows["wrev01"] = [
      "最新回报：",
      "【VERDICT】",
      "fail",
      "【ISSUES】",
      "1. ui | nav.home | 主页 | 和别处说法不一致 | 首页",
    ].join("\n");
    lines.length = 0;
    translate("issues", "--site", "example", "--review", "wrev01");
    expect(lines[0]).toBe("结论：fail；问题 1 条");
    const file = path.join(layout.workDirectory("zh"), "issues.json");
    expect(JSON.parse(readFileSync(file, "utf8"))).toEqual([
      { locale: "zh", lane: "ui", key: "nav.home", current: "主页", problem: "和别处说法不一致", suggestion: "首页" },
    ]);
    lines.length = 0;
    expect(translate("fix", "--site", "example", "--file", file)).toBe(0);
    expect(lines).toEqual(["  zh 模板界面文字（1 条）：wa0001 已发回"]);
    expect(fleet.sent).toHaveLength(1);
    expect(existsSync(fleet.sent[0]?.promptFile ?? "")).toBe(true);
  });

  it("cancels a worker that is still running and then asks it to hand in its report; a stopped one is only asked", () => {
    const { lines, fleet, translate } = harness([]);
    fleet.rows = [worker("wrev01", "工作中")];
    expect(translate("wrapup", "--site", "example", "--id", "wrev01")).toBe(0);
    expect(fleet.cancelled).toEqual(["wrev01"]);
    expect(fleet.sent).toHaveLength(1);
    expect(readFileSync(fleet.sent[0]?.promptFile ?? "", "utf8")).toContain("现在就交回报");
    fleet.rows = [worker("wrev02", "已取消")];
    expect(translate("wrapup", "--site", "example", "--id", "wrev02")).toBe(0);
    expect(fleet.cancelled).toEqual(["wrev01"]);
    expect(fleet.sent).toHaveLength(2);
    expect(lines.at(-1)).toContain("已催 wrev02 现在交报告");
    fleet.sendResult = { ok: false, output: "还在排队\n详情" };
    expect(translate("wrapup", "--site", "example", "--id", "wrev02")).toBe(1);
    expect(lines.at(-1)).toBe("催 wrev02 失败：还在排队");
  });

  const LISTED: ExtraLocale[] = [
    { code: "zh", tag: "zh-CN", label: "中文" },
    { code: "de", tag: "de-DE", label: "Deutsch", published: false },
  ];

  it("dispatches every language the site lists except the default one with --locale all", () => {
    const { lines, fleet, translate } = harness([], LISTED);
    expect(translate("dispatch", "--site", "example", "--locale", "all", "--lane", "ui")).toBe(0);
    expect(lines).toEqual(["== zh", "  wa0001  模板界面文字", "== de", "  wa0002  模板界面文字"]);
    expect(fleet.dispatched.map((request) => request.title)).toEqual([
      "翻译：模板界面文字（简体中文，example）",
      "翻译：模板界面文字（德语，example）",
    ]);
  });

  it("plans every listed language with --locale all and says so when the site has only the default language", () => {
    const listed = harness([], LISTED);
    expect(listed.translate("plan", "--site", "example", "--locale", "all", "--lane", "ui")).toBe(0);
    expect(listed.lines.filter((line) => line.startsWith("=="))).toEqual(["== zh", "== de"]);
    const alone = harness([]);
    expect(alone.translate("dispatch", "--site", "example", "--locale", "all")).toBe(0);
    expect(alone.lines).toEqual(["这个站只开了默认语言，没有要翻的"]);
    expect(alone.fleet.dispatched).toEqual([]);
  });

  it("records where translations came from by running the baseline for each language and lane", () => {
    const { calls, translate } = harness([], LISTED);
    expect(translate("baseline", "--site", "example", "--locale", "all", "--only", "nav.home")).toBe(0);
    const runs = calls.filter((call) => call.args.includes("apps/site/scripts/baseline-translations.ts"));
    expect(
      runs.map((call) => [
        argAfter(call.args, "--locale"),
        argAfter(call.args, "--lane"),
        argAfter(call.args, "--only"),
      ]),
    ).toEqual([
      ["zh", "ui", "nav.home"],
      ["zh", "site", "nav.home"],
      ["de", "ui", "nav.home"],
      ["de", "site", "nav.home"],
    ]);
    // 数据原话的键就是原话本身，没有来源可记。
    expect(() => translate("baseline", "--site", "example", "--locale", "zh", "--lane", "values")).toThrow(
      "数据原话不记来源",
    );
  });

  it("passes the gap check through and exits non-zero when it does", () => {
    const { lines, translate } = harness([]);
    expect(translate("gaps", "--site", "example", "--locale", "all")).toBe(0);
    expect(lines).toEqual(["命令输出"]);
  });

  it("prints the usage for an unknown command", () => {
    const { translate } = harness([]);
    expect(translate("nothing")).toBe(1);
  });
});
