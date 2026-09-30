import { existsSync } from "node:fs";
import type { SiteContext } from "../site-config.js";
import type { TranslateLayout } from "./layout.js";
import { recordOutcome } from "./ledger.js";
import type { CommandRunner } from "./runner.js";
import type { Lane } from "./types.js";

// 验收：把苦工交来的稿子并进译文文件。合并和逐句检查都在网站的并入命令里做（apps/site/scripts/apply-translation.ts），
// 有问题就一个字不写，这里只负责跑它、读它的结论、记账。

export interface ApplyReport {
  readonly ok: boolean;
  readonly problems: readonly string[];
  readonly warnings: readonly string[];
  readonly changed: number;
  readonly stillMissing: number;
  /** 写进了哪个文件（相对项目目录）；没写（只验、或没通过）时是 null。 */
  readonly written: string | null;
}

function failed(problem: string): ApplyReport {
  return { ok: false, problems: [problem], warnings: [], changed: 0, stillMissing: 0, written: null };
}

/** 并入命令最后一行是 JSON，前面可能夹着别的输出。 */
export function parseApplyReport(output: string): ApplyReport {
  const line = output
    .split(/\r?\n/)
    .reverse()
    .find((text) => text.startsWith("{"));
  if (line === undefined) return failed(`并入命令没有给出结论：${output.trim().slice(0, 300)}`);
  const data = JSON.parse(line) as Record<string, unknown>;
  const list = (value: unknown): string[] => (Array.isArray(value) ? value.map(String) : []);
  return {
    ok: data["ok"] === true,
    problems: list(data["problems"]),
    warnings: list(data["warnings"]),
    changed: Number(data["changed"]),
    stillMissing: Number(data["stillMissing"]),
    written: typeof data["written"] === "string" ? data["written"] : null,
  };
}

export interface AcceptInput {
  readonly context: SiteContext;
  readonly layout: TranslateLayout;
  readonly run: CommandRunner;
  readonly locale: string;
  readonly tag: string;
  readonly lane: Lane;
  /** 只验不写（苦工交稿前自己验）。 */
  readonly dryRun: boolean;
  readonly now: () => Date;
}

export function applyLane(input: AcceptInput): ApplyReport {
  const { context, layout, locale, lane } = input;
  const resultFile = layout.resultFile(locale, lane);
  if (!existsSync(resultFile)) return failed(`苦工还没交稿：找不到 ${resultFile}`);
  const args = [
    "-s",
    "tsx",
    "apps/site/scripts/apply-translation.ts",
    "--site",
    context.siteId,
    "--locale",
    locale,
    "--lane",
    lane,
    "--result",
    resultFile,
    "--tag",
    input.tag,
    "--json",
  ];
  if (input.dryRun) args.push("--dry-run");
  const { output } = input.run("pnpm", args, { cwd: context.projectRoot, timeoutSeconds: 300 });
  return parseApplyReport(output);
}

/** 验收一路：并进去、记账；写了文件就顺手按项目的格式整理一遍。 */
export function acceptLane(input: AcceptInput): ApplyReport {
  const report = applyLane({ ...input, dryRun: false });
  if (report.written !== null) {
    // 整理格式的命令对被忽略的文件（站点目录）什么也不做，对网站目录里的译文文件会按项目格式排好。
    input.run("pnpm", ["-s", "prettier", "--write", report.written], {
      cwd: input.context.projectRoot,
      timeoutSeconds: 120,
    });
  }
  recordOutcome(input.layout, {
    locale: input.locale,
    lane: input.lane,
    ok: report.ok,
    changed: report.changed,
    stillMissing: report.stillMissing,
    problems: report.problems,
    at: input.now().toISOString(),
  });
  return report;
}
