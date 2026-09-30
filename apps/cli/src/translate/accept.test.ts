import { mkdirSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { SiteContext } from "../site-config.js";
import { acceptLane, applyLane, parseApplyReport } from "./accept.js";
import { createLayout } from "./layout.js";
import { readOutcomes } from "./ledger.js";
import { argAfter, fakeRunner, temporaryDirectory } from "./test-support.js";

describe("parseApplyReport", () => {
  it("reads the conclusion on the last line, ignoring noise before it", () => {
    const output = [
      "> pnpm 的提示",
      '{"ok":true,"problems":[],"warnings":["nav.home：是空的"],"changed":4,"stillMissing":1,"written":"apps/site/src/locales/zh.json"}',
    ].join("\n");
    expect(parseApplyReport(output)).toEqual({
      ok: true,
      problems: [],
      warnings: ["nav.home：是空的"],
      changed: 4,
      stillMissing: 1,
      written: "apps/site/src/locales/zh.json",
    });
  });

  it("turns a missing conclusion into a failure that shows what the command said", () => {
    const report = parseApplyReport("Error: 没有这个文件\n    at main");
    expect(report.ok).toBe(false);
    expect(report.problems[0]).toContain("并入命令没有给出结论");
    expect(report.problems[0]).toContain("没有这个文件");
  });
});

function setup() {
  const root = temporaryDirectory();
  const layout = createLayout(root, "demo");
  // 并入命令只用到项目目录和站点标识，测试里不用造整个站点上下文。
  const context = { projectRoot: root, siteId: "demo" } as unknown as SiteContext;
  return { root, layout, context };
}

const now = () => new Date("2026-10-01T03:00:00Z");

describe("applyLane and acceptLane", () => {
  it("says the worker has not handed in a draft when the result file is missing, without running anything", () => {
    const { layout, context } = setup();
    const { run, calls } = fakeRunner(() => ({ ok: true, output: "" }));
    const report = applyLane({ context, layout, run, locale: "zh", tag: "zh-CN", lane: "ui", dryRun: false, now });
    expect(report.ok).toBe(false);
    expect(report.problems[0]).toContain("苦工还没交稿");
    expect(calls).toEqual([]);
  });

  it("runs the apply command on the result file, in dry-run mode when asked", () => {
    const { layout, context } = setup();
    mkdirSync(layout.workDirectory("zh"), { recursive: true });
    writeFileSync(layout.resultFile("zh", "values"), "{}");
    const { run, calls } = fakeRunner(() => ({
      ok: true,
      output: '{"ok":true,"problems":[],"warnings":[],"changed":0,"stillMissing":0,"written":null}',
    }));
    applyLane({ context, layout, run, locale: "zh", tag: "zh-CN", lane: "values", dryRun: true, now });
    const args = calls[0]?.args ?? [];
    expect(calls[0]?.command).toBe("pnpm");
    expect(args).toContain("apps/site/scripts/apply-translation.ts");
    expect(argAfter(args, "--lane")).toBe("values");
    expect(argAfter(args, "--tag")).toBe("zh-CN");
    expect(argAfter(args, "--result")).toBe(layout.resultFile("zh", "values"));
    expect(args).toContain("--dry-run");
  });

  it("records the outcome, and tidies the format of a file that was written", () => {
    const { layout, context } = setup();
    mkdirSync(layout.workDirectory("zh"), { recursive: true });
    writeFileSync(layout.resultFile("zh", "ui"), "{}");
    const { run, calls } = fakeRunner((call) =>
      call.args.includes("--json")
        ? {
            ok: true,
            output:
              '{"ok":true,"problems":[],"warnings":[],"changed":7,"stillMissing":2,"written":"apps/site/src/locales/zh.json"}',
          }
        : { ok: true, output: "" },
    );
    const report = acceptLane({ context, layout, run, locale: "zh", tag: "zh-CN", lane: "ui", dryRun: false, now });
    expect(report.ok).toBe(true);
    expect(calls).toHaveLength(2);
    expect(calls[1]?.args).toEqual(["-s", "prettier", "--write", "apps/site/src/locales/zh.json"]);
    expect(calls[0]?.args).not.toContain("--dry-run");
    expect(readOutcomes(layout)).toEqual([
      {
        locale: "zh",
        lane: "ui",
        ok: true,
        changed: 7,
        stillMissing: 2,
        problems: [],
        at: "2026-10-01T03:00:00.000Z",
      },
    ]);
  });

  it("records a failed outcome and does not touch the format of anything", () => {
    const { layout, context } = setup();
    mkdirSync(layout.workDirectory("zh"), { recursive: true });
    writeFileSync(layout.resultFile("zh", "site"), "{}");
    const { run, calls } = fakeRunner(() => ({
      ok: false,
      output:
        '{"ok":false,"problems":["nav.home：句式写坏了"],"warnings":[],"changed":0,"stillMissing":0,"written":null}',
    }));
    const report = acceptLane({ context, layout, run, locale: "zh", tag: "zh-CN", lane: "site", dryRun: false, now });
    expect(report.ok).toBe(false);
    expect(calls).toHaveLength(1);
    expect(readOutcomes(layout)[0]).toMatchObject({ ok: false, problems: ["nav.home：句式写坏了"] });
  });
});
