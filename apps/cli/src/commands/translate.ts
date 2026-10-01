import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { loadSiteContext, parseSiteId, type SiteContext } from "../site-config.js";
import { acceptLane, applyLane, type ApplyReport } from "../translate/accept.js";
import { returnBrief, wrapUpBrief, type BriefContext } from "../translate/brief.js";
import { dispatchPlans } from "../translate/dispatch.js";
import { createFleet, isRunning, type Fleet } from "../translate/fleet.js";
import { checkGaps } from "../translate/gaps.js";
import { createLayout, type TranslateLayout } from "../translate/layout.js";
import { appendLine, readLanes, readLines, readOutcomes } from "../translate/ledger.js";
import { loadSiteNotes } from "../translate/notes.js";
import { planLocale, translateSiteOf, type LanePlan } from "../translate/plan.js";
import { loadProfile } from "../translate/profile.js";
import { dispatchReview, isJudgedIssue, parseReport, planReview, sendFixes } from "../translate/review.js";
import { runCommand, type CommandRunner } from "../translate/runner.js";
import { statusRows } from "../translate/status.js";
import { LANE_LABELS, parseLanes, type Lane, type LaneRecord } from "../translate/types.js";

// pnpm wiki translate <命令> --site <站点> --locale <语言> ...：一种语言的翻译，从查漏、拆活、派苦工、验收、复核到返工。

export const TRANSLATE_USAGE = [
  "  pnpm wiki translate gaps     --site <站点> --locale <语言代码|all>                  查还缺哪些译文（句子、过期的句子、数据原话、国家写法）",
  "  pnpm wiki translate plan     --site <站点> --locale <语言|all> [--lane ui,site,values]   拆活：写待翻的稿子和任务书，不派活",
  "  pnpm wiki translate dispatch --site <站点> --locale <语言|all> [--lane ...] [--pool 池] [--timeout 分钟]   拆活并派出去（all：站点开了的每种外语各派一遍）",
  "  pnpm wiki translate baseline --site <站点> --locale <语言|all> [--lane ui,site] [--only 路径]   确认现有译文都对得上现在的原文，记下来源（查过期用）",
  "  pnpm wiki translate watch    --site <站点> [--locale <语言>] [--seconds 500]         等苦工交稿，自动验收；不通过的发回去改",
  "  pnpm wiki translate accept   --site <站点> --locale <语言> --lane <路>               手动验收一路（苦工超时但稿子已经写好时）",
  "  pnpm wiki translate verify   --site <站点> --locale <语言> --lane <路>               只检查稿子，不写文件（苦工交稿前自己验）",
  "  pnpm wiki translate status   --site <站点> [--locale <语言>]                         这一轮到哪一步了",
  "  pnpm wiki translate review   --site <站点> --locale <语言|all> [--lane ...] [--pool 池]  派复核苦工",
  "  pnpm wiki translate issues   --site <站点> --review <复核编号> [--out <文件>]         读复核意见，写成可以删误报的清单",
  "  pnpm wiki translate fix      --site <站点> --file <意见清单.json>                    把判过真伪的意见发回原来翻这一路的苦工",
  "  pnpm wiki translate wrapup   --site <站点> --id <苦工编号>                           苦工超时还没交报告：取消它再催它现在交（会话留着，它读过的东西不丢）",
].join("\n");

export interface TranslateDeps {
  readonly run: CommandRunner;
  readonly fleet: Fleet;
  readonly now: () => Date;
  readonly out: (line: string) => void;
}

export function realDeps(projectRoot: string): TranslateDeps {
  return {
    run: runCommand,
    fleet: createFleet(projectRoot),
    now: () => new Date(),
    out: (line) => process.stdout.write(`${line}\n`),
  };
}

interface Options {
  readonly site: string | undefined;
  readonly locale: string | undefined;
  readonly lane: string | undefined;
  readonly pool: string | undefined;
  readonly timeout: number | undefined;
  readonly seconds: number | undefined;
  readonly review: string | undefined;
  readonly id: string | undefined;
  readonly file: string | undefined;
  readonly out: string | undefined;
  readonly only: string | undefined;
}

function positive(flag: string, value: string): number {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) throw new Error(`${flag} 后面要跟一个正数`);
  return number;
}

export function parseTranslateOptions(args: readonly string[]): Options {
  const values = new Map<string, string>();
  for (let index = 0; index < args.length; index += 2) {
    const flag = args[index];
    const value = args[index + 1];
    if (!flag?.startsWith("--")) throw new Error(`不认识的参数：${String(flag)}`);
    if (value === undefined || value.startsWith("--")) throw new Error(`${flag} 后面要跟一个值`);
    values.set(flag, value);
  }
  const known = [
    "--site",
    "--locale",
    "--lane",
    "--pool",
    "--timeout",
    "--seconds",
    "--review",
    "--id",
    "--file",
    "--out",
    "--only",
  ];
  for (const flag of values.keys()) if (!known.includes(flag)) throw new Error(`不认识的参数：${flag}`);
  const timeout = values.get("--timeout");
  const seconds = values.get("--seconds");
  return {
    site: values.get("--site"),
    locale: values.get("--locale"),
    lane: values.get("--lane"),
    pool: values.get("--pool"),
    timeout: timeout === undefined ? undefined : positive("--timeout", timeout),
    seconds: seconds === undefined ? undefined : positive("--seconds", seconds),
    review: values.get("--review"),
    id: values.get("--id"),
    file: values.get("--file"),
    out: values.get("--out"),
    only: values.get("--only"),
  };
}

interface Setup {
  readonly context: SiteContext;
  readonly layout: TranslateLayout;
  readonly deps: TranslateDeps;
  readonly briefContextOf: (locale: string) => BriefContext;
  /** 语言标签：站点开了这种语言就用站点写的，没开用语言档案的。 */
  readonly tagOf: (locale: string) => string;
}

function need(value: string | undefined, flag: string): string {
  if (value === undefined) throw new Error(`缺少 ${flag}`);
  return value;
}

function setupFor(
  site: string | undefined,
  makeDeps: (projectRoot: string) => TranslateDeps,
  projectRoot: string | undefined,
): Setup {
  const context = loadSiteContext(parseSiteId(site), projectRoot);
  const notes = loadSiteNotes(context.siteDirectory);
  return {
    context,
    layout: createLayout(context.projectRoot, context.siteId),
    deps: makeDeps(context.projectRoot),
    briefContextOf: (locale) => ({
      projectRoot: context.projectRoot,
      siteId: context.siteId,
      siteName: context.site.name,
      profile: loadProfile(context.projectRoot, locale),
      notes,
    }),
    tagOf: (locale) =>
      context.site.locales.find((item) => item.code === locale)?.tag ?? loadProfile(context.projectRoot, locale).tag,
  };
}

/** 站点文字和数据原话要进站点包，这种语言得先在站点配置里开上；模板界面文字不要求。 */
function assertLocaleListed(setup: Setup, locale: string, lanes: readonly Lane[]): void {
  if (!lanes.some((lane) => lane !== "ui")) return;
  if (!setup.context.site.locales.some((item) => item.code === locale)) {
    throw new Error(
      `站点「${setup.context.siteId}」的 site.json 里还没有语言「${locale}」：先在 locales 里加上，再翻站点文字和数据原话`,
    );
  }
}

function describePlan(plan: LanePlan, context: SiteContext): string {
  const brief = path.relative(context.projectRoot, plan.briefFile).replaceAll("\\", "/");
  const stale = plan.stale > 0 ? `（其中 ${String(plan.stale)} 处原文改过，要重翻）` : "";
  return `  ${LANE_LABELS[plan.lane]}：${String(plan.count)} ${plan.lane === "values" ? "条" : "处"}要翻${stale}，任务书 ${brief}`;
}

/** --locale all：站点开了的、默认语言以外的每种语言各做一遍；只写一种语言就只做这一种。 */
function eachLocale(setup: Setup, locale: string, run: (code: string) => number): number {
  if (locale !== "all") return run(locale);
  const { site } = setup.context;
  const codes = site.locales.map((item) => item.code).filter((code) => code !== site.defaultLocale);
  if (codes.length === 0) {
    setup.deps.out("这个站只开了默认语言，没有要翻的");
    return 0;
  }
  let failed = 0;
  for (const code of codes) {
    setup.deps.out(`== ${code}`);
    if (run(code) !== 0) failed += 1;
  }
  return failed > 0 ? 1 : 0;
}

function planFor(setup: Setup, locale: string, lanes: readonly Lane[]) {
  assertLocaleListed(setup, locale, lanes);
  const briefContext = setup.briefContextOf(locale);
  const gap = checkGaps(setup.context, setup.deps.run, setup.layout, locale, setup.tagOf(locale));
  return planLocale({ site: translateSiteOf(setup.context), layout: setup.layout, briefContext, gap, lanes });
}

function printAccept(out: (line: string) => void, report: ApplyReport): void {
  if (report.ok) {
    out(
      `   已并入 ${report.written ?? "（没写文件）"}：新写或改动 ${String(report.changed)} 处，还没翻 ${String(report.stillMissing)} 处`,
    );
  } else {
    out(`   没通过，${String(report.problems.length)} 处要改：`);
    for (const problem of report.problems.slice(0, 8)) out(`     ✗ ${problem}`);
    if (report.problems.length > 8) out(`     ……还有 ${String(report.problems.length - 8)} 处`);
  }
  for (const warning of report.warnings.slice(0, 5)) out(`   提醒：${warning}`);
  if (report.warnings.length > 5) out(`   ……还有 ${String(report.warnings.length - 5)} 条提醒`);
}

// ---- 各命令 ----

function gaps(setup: Setup, options: Options): number {
  const locale = need(options.locale, "--locale");
  const args = [
    "-s",
    "tsx",
    "apps/site/scripts/check-translations.ts",
    "--site",
    setup.context.siteId,
    "--locale",
    locale,
  ];
  if (locale !== "all") args.push("--tag", setup.tagOf(locale));
  const result = setup.deps.run("pnpm", args, { cwd: setup.context.projectRoot, timeoutSeconds: 300 });
  setup.deps.out(result.output.trimEnd());
  return result.ok ? 0 : 1;
}

function plan(setup: Setup, options: Options): number {
  const locale = need(options.locale, "--locale");
  return eachLocale(setup, locale, (code) => {
    const result = planFor(setup, code, parseLanes(options.lane));
    for (const item of result.plans) setup.deps.out(describePlan(item, setup.context));
    for (const item of result.skipped) setup.deps.out(`  ${LANE_LABELS[item.lane]}：${item.reason}`);
    return 0;
  });
}

function dispatch(setup: Setup, options: Options): number {
  const locale = need(options.locale, "--locale");
  return eachLocale(setup, locale, (code) => {
    const result = planFor(setup, code, parseLanes(options.lane));
    for (const item of result.skipped) setup.deps.out(`  ${LANE_LABELS[item.lane]}：${item.reason}`);
    const sent = dispatchPlans({
      projectRoot: setup.context.projectRoot,
      layout: setup.layout,
      fleet: setup.deps.fleet,
      locale: code,
      plans: result.plans,
      pool: options.pool,
      timeoutMinutes: options.timeout,
      now: setup.deps.now,
    });
    for (const item of sent.dispatched) setup.deps.out(`  ${item.id}  ${LANE_LABELS[item.lane]}`);
    for (const item of sent.notDispatched) setup.deps.out(`  没派：${LANE_LABELS[item.lane]}——${item.reason}`);
    return sent.notDispatched.length > 0 ? 1 : 0;
  });
}

/** 确认现有译文都对得上现在的原文，把来源记下来（第一次启用来源记录，或手改了译文之后）。数据原话不记来源。 */
function baseline(setup: Setup, options: Options): number {
  const locale = need(options.locale, "--locale");
  const lanes = parseLanes(options.lane ?? "ui,site");
  if (lanes.includes("values")) throw new Error("数据原话不记来源，--lane 只能写 ui、site");
  return eachLocale(setup, locale, (code) => {
    let failed = 0;
    for (const lane of lanes) {
      const args = [
        "-s",
        "tsx",
        "apps/site/scripts/baseline-translations.ts",
        "--site",
        setup.context.siteId,
        "--locale",
        code,
        "--lane",
        lane,
      ];
      if (options.only !== undefined) args.push("--only", options.only);
      const result = setup.deps.run("pnpm", args, { cwd: setup.context.projectRoot, timeoutSeconds: 120 });
      setup.deps.out(result.output.trimEnd());
      if (!result.ok) failed += 1;
    }
    return failed > 0 ? 1 : 0;
  });
}

/** 同一路验收连着不通过这么多次，不再自动发回去改，交给主会话看。 */
const MAX_AUTO_RETURNS = 2;

/** 验收没通过：把问题原样发回翻这一路的苦工，接着它的会话改。 */
function returnToWorker(setup: Setup, record: LaneRecord, lane: Lane, report: ApplyReport): void {
  const { out } = setup.deps;
  const failures = readOutcomes(setup.layout).filter(
    (item) => item.locale === record.locale && item.lane === lane && !item.ok && item.at >= record.at,
  ).length;
  if (failures > MAX_AUTO_RETURNS) {
    out(
      `   已经发回改过 ${String(MAX_AUTO_RETURNS)} 次还没过，主会话看一下（translate verify / fleet show ${record.id}）`,
    );
    return;
  }
  const file = setup.layout.fixFile(record.locale, lane, String(setup.deps.now().getTime()));
  mkdirSync(path.dirname(file), { recursive: true });
  const text = returnBrief(
    setup.briefContextOf(record.locale),
    record.locale,
    lane,
    setup.layout.resultFile(record.locale, lane),
    report.problems,
  );
  writeFileSync(file, text);
  const sent = setup.deps.fleet.send(record.id, file, 20);
  out(
    sent.ok
      ? `   已把问题发回 ${record.id}，等它改完`
      : `   发回 ${record.id} 失败：${sent.output.trim().split(/\r?\n/)[0] ?? ""}`,
  );
}

function acceptRecord(setup: Setup, record: LaneRecord): void {
  const { out } = setup.deps;
  if (record.kind === "review") {
    out(`   复核交回了：pnpm wiki translate issues --site ${setup.context.siteId} --review ${record.id}`);
    return;
  }
  const report = acceptLane({
    context: setup.context,
    layout: setup.layout,
    run: setup.deps.run,
    locale: record.locale,
    tag: setup.tagOf(record.locale),
    lane: record.kind,
    dryRun: false,
    now: setup.deps.now,
  });
  printAccept(out, report);
  if (!report.ok && !report.problems.some((problem) => problem.startsWith("苦工还没交稿"))) {
    returnToWorker(setup, record, record.kind, report);
  }
}

function watch(setup: Setup, options: Options): number {
  const { out, fleet } = setup.deps;
  const deadline = setup.deps.now().getTime() + (options.seconds ?? 500) * 1000;
  const processed = new Set(readLines(setup.layout.processedFile));
  for (;;) {
    const records = new Map(
      readLanes(setup.layout)
        .filter((record) => options.locale === undefined || record.locale === options.locale)
        .map((record) => [record.id, record]),
    );
    const rows = fleet.list().filter((row) => records.has(row.id));
    for (const row of rows) {
      // 接着原来的会话返工以后，同一路会再结束一次，时长不同，按编号加时长认。
      const key = `${row.id} ${row.duration}`;
      const record = records.get(row.id);
      if (record === undefined || isRunning(row.status) || processed.has(key)) continue;
      processed.add(key);
      appendLine(setup.layout.processedFile, key);
      out(`-- ${row.id} ${row.status} ${row.duration} ${row.title}`);
      acceptRecord(setup, record);
    }
    const running = rows.filter((row) => isRunning(row.status)).map((row) => row.id);
    if (running.length === 0) {
      out("账上没有在跑的了");
      return 0;
    }
    const left = Math.floor((deadline - setup.deps.now().getTime()) / 1000);
    if (left < 20) {
      out(`还有 ${String(running.length)} 路在跑：${running.join(" ")}`);
      return 0;
    }
    fleet.wait(running, Math.min(60, left));
  }
}

function accept(setup: Setup, options: Options): number {
  const locale = need(options.locale, "--locale");
  let failed = 0;
  for (const lane of parseLanes(need(options.lane, "--lane"))) {
    setup.deps.out(`== ${locale} ${LANE_LABELS[lane]}`);
    const report = acceptLane({
      context: setup.context,
      layout: setup.layout,
      run: setup.deps.run,
      locale,
      tag: setup.tagOf(locale),
      lane,
      dryRun: false,
      now: setup.deps.now,
    });
    printAccept(setup.deps.out, report);
    if (!report.ok) failed += 1;
  }
  return failed > 0 ? 1 : 0;
}

function verify(setup: Setup, options: Options): number {
  const locale = need(options.locale, "--locale");
  const lane = parseLanes(need(options.lane, "--lane"))[0];
  if (lane === undefined) throw new Error("--lane 要写 ui、site 或 values 里的一个");
  const report = applyLane({
    context: setup.context,
    layout: setup.layout,
    run: setup.deps.run,
    locale,
    tag: setup.tagOf(locale),
    lane,
    dryRun: true,
    now: setup.deps.now,
  });
  const { out } = setup.deps;
  for (const problem of report.problems) out(`  ✗ ${problem}`);
  for (const warning of report.warnings) out(`  · 提醒：${warning}`);
  out(
    report.ok
      ? `通过：新写或改动 ${String(report.changed)} 处，合并后还没翻 ${String(report.stillMissing)} 处`
      : `不通过：${String(report.problems.length)} 处要改，改完再运行这条命令`,
  );
  return report.ok ? 0 : 1;
}

function status(setup: Setup, options: Options): number {
  const rows = statusRows({
    layout: setup.layout,
    lanes: readLanes(setup.layout),
    outcomes: readOutcomes(setup.layout),
    workers: setup.deps.fleet.list(),
    fileExists: existsSync,
    locale: options.locale,
  });
  if (rows.length === 0) {
    setup.deps.out("账上还没有苦工（用 translate dispatch 派的才记账）");
    return 0;
  }
  for (const row of rows) setup.deps.out(`${row.locale.padEnd(4)} ${row.name.padEnd(8)} ${row.id}  ${row.state}`);
  return 0;
}

function reviewLocale(setup: Setup, options: Options, locale: string): number {
  const reviewPlan = planReview(
    translateSiteOf(setup.context),
    setup.layout,
    setup.briefContextOf(locale),
    locale,
    parseLanes(options.lane),
  );
  for (const item of reviewPlan.skipped) setup.deps.out(`  ${LANE_LABELS[item.lane]}：没法复核，${item.reason}`);
  const result = dispatchReview({
    projectRoot: setup.context.projectRoot,
    layout: setup.layout,
    fleet: setup.deps.fleet,
    locale,
    plan: reviewPlan,
    pool: options.pool,
    timeoutMinutes: options.timeout ?? 40,
    now: setup.deps.now,
  });
  if ("reason" in result) {
    setup.deps.out(`没派出复核：${result.reason}`);
    return 1;
  }
  setup.deps.out(`  ${result.id}  复核 ${locale}（${reviewPlan.lanes.map((lane) => LANE_LABELS[lane]).join("、")}）`);
  return 0;
}

function review(setup: Setup, options: Options): number {
  const locale = need(options.locale, "--locale");
  return eachLocale(setup, locale, (code) => reviewLocale(setup, options, code));
}

function issues(setup: Setup, options: Options): number {
  const id = need(options.review, "--review");
  const record = readLanes(setup.layout).find((item) => item.id === id);
  const locale = options.locale ?? record?.locale;
  if (locale === undefined) throw new Error(`账上没有 ${id} 这一路，请用 --locale 写明是哪种语言`);
  const report = parseReport(setup.deps.fleet.show(id));
  const { out } = setup.deps;
  out(`结论：${report.verdict ?? "回报里没写"}；问题 ${String(report.issues.length)} 条`);
  report.issues.forEach((issue, index) => {
    out(
      `${String(index + 1)}. [${issue.lane}] ${issue.key}\n   现在：${issue.current}\n   问题：${issue.problem}\n   建议：${issue.suggestion}`,
    );
  });
  if (report.unparsed.length > 0) {
    out("\n没按五段格式写的行（人看，必要时自己补进清单）：");
    for (const line of report.unparsed) out(`  ${line}`);
  }
  const file = options.out ?? path.join(setup.layout.workDirectory(locale), "issues.json");
  mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  writeFileSync(
    path.resolve(file),
    `${JSON.stringify(
      report.issues.map((issue) => ({ locale, ...issue })),
      null,
      2,
    )}\n`,
  );
  out(
    `\n意见清单写到 ${file}：删掉你判为误报的条目，再运行 pnpm wiki translate fix --site ${setup.context.siteId} --file ${file}`,
  );
  return 0;
}

function fix(setup: Setup, options: Options): number {
  const file = path.resolve(need(options.file, "--file"));
  const raw: unknown = JSON.parse(readFileSync(file, "utf8"));
  if (!Array.isArray(raw) || !raw.every(isJudgedIssue)) {
    throw new Error(`${file} 要写成一列意见，每条有 locale、lane、key、current、problem、suggestion`);
  }
  const results = sendFixes(
    setup.layout,
    setup.deps.fleet,
    (locale) => setup.briefContextOf(locale),
    raw,
    String(setup.deps.now().getTime()),
  );
  for (const item of results) {
    setup.deps.out(`  ${item.locale} ${LANE_LABELS[item.lane]}（${String(item.count)} 条）：${item.detail}`);
  }
  return results.some((item) => item.result !== "sent") ? 1 : 0;
}

function wrapup(setup: Setup, options: Options): number {
  const id = need(options.id, "--id");
  const { fleet, out } = setup.deps;
  // 发消息要等苦工停下；还在跑的先取消，取消后会话还在，接着发也行。
  if (fleet.list().some((row) => row.id === id && isRunning(row.status))) fleet.cancel(id);
  const file = path.join(setup.layout.ledgerDirectory, "wrapup.md");
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, wrapUpBrief(setup.context.projectRoot));
  const sent = fleet.send(id, file, 15);
  out(
    sent.ok
      ? `已催 ${id} 现在交报告，过几分钟用 translate watch 或 fleet show ${id} 看`
      : `催 ${id} 失败：${sent.output.trim().split(/\r?\n/)[0] ?? ""}`,
  );
  return sent.ok ? 0 : 1;
}

const COMMANDS: Readonly<Record<string, (setup: Setup, options: Options) => number>> = {
  gaps,
  plan,
  dispatch,
  baseline,
  watch,
  accept,
  verify,
  status,
  review,
  issues,
  fix,
  wrapup,
};

/** translate 下面的子命令入口；返回退出码。 */
export function runTranslate(
  args: readonly string[],
  makeDeps: (projectRoot: string) => TranslateDeps = realDeps,
  projectRoot?: string,
): number {
  const [name, ...rest] = args;
  const command = name === undefined ? undefined : COMMANDS[name];
  if (command === undefined) {
    process.stderr.write(`用法：\n${TRANSLATE_USAGE}\n`);
    return 1;
  }
  const options = parseTranslateOptions(rest);
  return command(setupFor(options.site, makeDeps, projectRoot), options);
}
