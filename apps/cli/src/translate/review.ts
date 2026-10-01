import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fixBrief, reviewBrief, type BriefContext, type FixItem, type ReviewPair } from "./brief.js";
import { isRunning, type Fleet } from "./fleet.js";
import type { TranslateLayout } from "./layout.js";
import { readLanes, recordLane } from "./ledger.js";
import { readTree, type TranslateSite } from "./plan.js";
import { LANES, isMessageTree, parseLane, type Lane } from "./types.js";

// 复核：另一家模型对照英语原文，挑出译文里的问题。主会话判真伪，成立的发回原来那一路苦工改。

export interface ReviewIssue extends FixItem {
  readonly lane: Lane;
}

export interface ParsedReport {
  /** pass 或 fail；回报里没写时是 undefined。 */
  readonly verdict: string | undefined;
  readonly issues: readonly ReviewIssue[];
  /** 没按「路 | 键 | 现在 | 问题 | 建议」五段写的行，留给人看。 */
  readonly unparsed: readonly string[];
}

/** 第一段写的是路（ui、site、values），或者文件路径，都认得出是哪一路。 */
function laneOfFirstCell(cell: string): Lane | undefined {
  const text = cell.replaceAll("`", "").trim().toLowerCase();
  if ((LANES as readonly string[]).includes(text)) return parseLane(text);
  if (text.includes("values")) return "values";
  if (text.includes("apps/site/src/locales") || text.includes("apps\\site\\src\\locales")) return "ui";
  if (/sites[\\/][^\\/]+[\\/]locales/.test(text)) return "site";
  return undefined;
}

/** 从 fleet show 的输出里读复核苦工的最新回报：结论和问题清单。 */
export function parseReport(show: string): ParsedReport {
  const body = show.slice(Math.max(0, show.lastIndexOf("最新回报")));
  const verdict = /【VERDICT】\s*([A-Za-z]+)/.exec(body)?.[1]?.toLowerCase();
  const start = body.search(/【ISSUES】/);
  if (start === -1) return { verdict, issues: [], unparsed: [] };
  const rest = body.slice(start + "【ISSUES】".length);
  const end = rest.search(/【[A-Z_]+】/);
  const lines = (end === -1 ? rest : rest.slice(0, end)).split(/\r?\n/).map((line) => line.trim());
  const issues: ReviewIssue[] = [];
  const unparsed: string[] = [];
  for (const line of lines) {
    if (line === "") continue;
    const cells = line
      .replace(/^(\d+[.、)]\s*|[-*]\s+)/, "")
      .split("|")
      .map((cell) => cell.trim());
    const lane = cells.length >= 5 ? laneOfFirstCell(cells[0] ?? "") : undefined;
    if (lane === undefined) {
      unparsed.push(line);
      continue;
    }
    const [, key = "", current = "", problem = "", ...suggestion] = cells;
    issues.push({ lane, key: key.replaceAll("`", ""), current, problem, suggestion: suggestion.join(" | ") });
  }
  return { verdict, issues, unparsed };
}

export interface ReviewPlan {
  readonly briefFile: string;
  readonly title: string;
  readonly lanes: readonly Lane[];
  /** 这次没法复核的路和原因（译文文件还没有）。 */
  readonly skipped: readonly { readonly lane: Lane; readonly reason: string }[];
}

/** 拆复核：每种语言一路，把三对要对照的文件写进任务书。数据原话整理成一对一对的对照表。 */
export function planReview(
  site: TranslateSite,
  layout: TranslateLayout,
  briefContext: BriefContext,
  locale: string,
  lanes: readonly Lane[],
): ReviewPlan {
  const pairs: ReviewPair[] = [];
  const skipped: { lane: Lane; reason: string }[] = [];
  for (const lane of lanes) {
    if (lane === "ui") {
      const translated = path.join(site.templateLocalesDirectory, `${locale}.json`);
      if (existsSync(translated))
        pairs.push({ lane, source: path.join(site.templateLocalesDirectory, "en.json"), translated });
      else skipped.push({ lane, reason: "模板界面文字的译文文件还没有" });
      continue;
    }
    const translated = path.join(site.siteLocalesDirectory, `${locale}.json`);
    if (!existsSync(translated)) {
      skipped.push({ lane, reason: "站点的译文文件还没有" });
      continue;
    }
    if (lane === "site") {
      pairs.push({ lane, source: path.join(site.siteLocalesDirectory, `${site.defaultLocale}.json`), translated });
      continue;
    }
    const table = readTree(translated)["values"];
    const entries = isMessageTree(table) ? Object.entries(table) : [];
    if (entries.length === 0) {
      skipped.push({ lane, reason: "数据原话还没有译文" });
      continue;
    }
    // 上一轮翻译苦工交回的稿子里有哪些原话，就是这次新译的；只是补译一部分时，复核只挑这些。
    const resultFile = layout.resultFile(locale, "values");
    const fresh = existsSync(resultFile) ? new Set(Object.keys(readTree(resultFile))) : undefined;
    const freshCount = fresh === undefined ? 0 : entries.filter(([original]) => fresh.has(original)).length;
    const freshOnly = fresh !== undefined && freshCount > 0 && freshCount < entries.length;
    const file = layout.reviewValuesFile(locale);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(
      file,
      `${JSON.stringify(
        entries.map(([original, translation]) =>
          freshOnly ? { original, translation, new: fresh.has(original) } : { original, translation },
        ),
        null,
        2,
      )}\n`,
    );
    pairs.push({
      lane,
      source: file,
      translated: file,
      ...(freshOnly ? { fresh: { count: freshCount, total: entries.length } } : {}),
    });
  }
  const briefFile = layout.reviewBriefFile(
    locale,
    pairs.map((pair) => pair.lane),
  );
  mkdirSync(path.dirname(briefFile), { recursive: true });
  writeFileSync(briefFile, reviewBrief(briefContext, pairs));
  return {
    briefFile,
    title: `翻译复核：${briefContext.profile.name}（${site.siteId}）`,
    lanes: pairs.map((pair) => pair.lane),
    skipped,
  };
}

export interface ReviewDispatchInput {
  readonly projectRoot: string;
  readonly layout: TranslateLayout;
  readonly fleet: Fleet;
  readonly locale: string;
  readonly plan: ReviewPlan;
  readonly pool: string | undefined;
  readonly timeoutMinutes: number;
  readonly now: () => Date;
}

/** 派出复核苦工；返回编号，没派出去时返回 undefined 和原因。 */
export function dispatchReview(input: ReviewDispatchInput): { id: string } | { reason: string } {
  const { layout, fleet, locale, plan } = input;
  if (plan.lanes.length === 0) return { reason: "没有可复核的文件" };
  const running = new Set(
    fleet
      .list()
      .filter((row) => isRunning(row.status))
      .map((row) => row.id),
  );
  // 复核的路不同（例如站点文字和数据原话各派一个）可以同时跑，同一组路上一个还在跑才不重派。
  const sameLanes = (record: readonly Lane[]) =>
    record.length === plan.lanes.length && record.every((lane) => plan.lanes.includes(lane));
  const busy = readLanes(layout).find(
    (record) =>
      record.kind === "review" && record.locale === locale && sameLanes(record.lanes) && running.has(record.id),
  );
  if (busy !== undefined) return { reason: `上一个复核 ${busy.id} 还在跑` };
  const { id, output } = fleet.dispatch({
    role: "reviewer",
    title: plan.title,
    timeoutMinutes: input.timeoutMinutes,
    pool: input.pool,
    promptFile: plan.briefFile,
  });
  if (id === undefined) return { reason: `fleet 没派出去：${output.trim().split(/\r?\n/)[0] ?? ""}` };
  recordLane(layout, {
    id,
    locale,
    kind: "review",
    lanes: plan.lanes,
    title: plan.title,
    brief: path.relative(input.projectRoot, plan.briefFile).replaceAll("\\", "/"),
    at: input.now().toISOString(),
  });
  return { id };
}

/** 判过真伪的意见：每条带语言和路，由主会话把误报删掉后交给 fix。 */
export interface JudgedIssue extends ReviewIssue {
  readonly locale: string;
}

export function isJudgedIssue(value: unknown): value is JudgedIssue {
  if (typeof value !== "object" || value === null) return false;
  const item = value as Record<string, unknown>;
  return (
    typeof item["locale"] === "string" &&
    typeof item["lane"] === "string" &&
    (LANES as readonly string[]).includes(item["lane"]) &&
    typeof item["key"] === "string" &&
    typeof item["current"] === "string" &&
    typeof item["problem"] === "string" &&
    typeof item["suggestion"] === "string"
  );
}

export interface FixDispatch {
  readonly locale: string;
  readonly lane: Lane;
  readonly count: number;
  readonly result: "sent" | "running" | "no-worker" | "failed";
  readonly detail: string;
}

/** 把意见按语言和路分好，各发回原来翻这一路的苦工，接着它的会话改。在跑的先不发。 */
export function sendFixes(
  layout: TranslateLayout,
  fleet: Fleet,
  briefContextOf: (locale: string) => BriefContext,
  issues: readonly JudgedIssue[],
  stamp: string,
): FixDispatch[] {
  const lanes = readLanes(layout);
  const running = new Set(
    fleet
      .list()
      .filter((row) => isRunning(row.status))
      .map((row) => row.id),
  );
  const groups = new Map<string, JudgedIssue[]>();
  for (const issue of issues) {
    const key = `${issue.locale}\u0000${issue.lane}`;
    groups.set(key, [...(groups.get(key) ?? []), issue]);
  }
  return [...groups.values()].map((group) => {
    const [first] = group;
    if (first === undefined) throw new Error("意见分组是空的");
    const { locale, lane } = first;
    const base = { locale, lane, count: group.length };
    const worker = lanes.filter((record) => record.locale === locale && record.kind === lane).at(-1);
    if (worker === undefined) return { ...base, result: "no-worker", detail: "账上没有翻这一路的苦工" } as const;
    if (running.has(worker.id))
      return { ...base, result: "running", detail: `${worker.id} 还在跑，等它停下再发` } as const;
    const file = layout.fixFile(locale, lane, stamp);
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, fixBrief(briefContextOf(locale), locale, lane, layout.resultFile(locale, lane), group));
    const sent = fleet.send(worker.id, file, 20);
    return sent.ok
      ? ({ ...base, result: "sent", detail: `${worker.id} 已发回` } as const)
      : ({
          ...base,
          result: "failed",
          detail: `${worker.id} 发送失败：${sent.output.trim().split(/\r?\n/)[0] ?? ""}`,
        } as const);
  });
}
