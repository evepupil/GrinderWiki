// 收数据一轮的派活和对账工具，给主会话用：把任务书派出去并记账；苦工交回后检查、入库；
// 按批派复核；把复核意见发回原来收这一款的那一路；随时看这一轮每款到了哪一步。
//
// 用法（在项目目录里运行）：
//   node .claude/skills/wiki-collect/tools/round.mjs dispatch --site <站点> [--pool 池] [--timeout 分钟] <任务书>...
//   node .claude/skills/wiki-collect/tools/round.mjs watch    --site <站点> [--seconds 500]
//   node .claude/skills/wiki-collect/tools/round.mjs accept   --site <站点> <编号或型号标识>...
//   node .claude/skills/wiki-collect/tools/round.mjs status   --site <站点>
//   node .claude/skills/wiki-collect/tools/round.mjs review   --site <站点> [--size 4] [--pool 池] [--timeout 分钟]
//   node .claude/skills/wiki-collect/tools/round.mjs fix      --site <站点> <意见文件.json>
//
// 账记在 .fleet/collect/<站点>/（不进 git）：lanes.jsonl 每派一路一行；review-queue.jsonl 是入库后等复核的；
// processed.txt 是 watch 处理过的结束记录。意见文件写成 [{ "slug": "型号标识", "message": "要改什么" }]。
import { spawnSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { reviewBrief } from "./brief.mjs";
import {
  checkVerdicts,
  chunk,
  isRunning,
  laneForSlug,
  parseFleetList,
  passedCheck,
  pendingReviews,
  readBrief,
  reportExcerpt,
} from "./round-lib.mjs";

const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..");

const USAGE = [
  "用法：node .claude/skills/wiki-collect/tools/round.mjs <命令> --site <站点> ...",
  "  dispatch [--pool 池] [--timeout 分钟] <任务书>...   派出去并记账",
  "  watch [--seconds 500]                               限定时间里等苦工结束，收一款的自动检查、入库",
  "  accept <编号或型号标识>...                          检查、合格就入库并排进复核名单",
  "  status                                              这一轮每款到了哪一步",
  "  review [--size 4] [--pool 池] [--timeout 分钟]      把等复核的按批派出去",
  "  fix <意见文件.json>                                 把复核意见发回原来收这一款的苦工",
].join("\n");

const say = (text) => process.stdout.write(`${text}\n`);
const indent = (text) =>
  text
    .trim()
    .split(/\r?\n/)
    .map((line) => `   ${line}`)
    .join("\n");
const toPosix = (path) => path.replace(/\\/g, "/");
const now = () => new Date().toISOString();

// ---- 账本 ----

function ledger(site) {
  const directory = join(PROJECT_ROOT, ".fleet", "collect", site);
  return {
    directory,
    lanes: join(directory, "lanes.jsonl"),
    queue: join(directory, "review-queue.jsonl"),
    processed: join(directory, "processed.txt"),
  };
}

const readLines = (file) => (existsSync(file) ? readFileSync(file, "utf8").split(/\r?\n/).filter(Boolean) : []);
const readJsonl = (file) => readLines(file).map((line) => JSON.parse(line));

function appendLine(file, line) {
  mkdirSync(dirname(file), { recursive: true });
  appendFileSync(file, `${line}\n`);
}

// ---- 跑命令 ----

/** 参数原样传给命令；带空格或别的符号的加引号。经过命令解释器，参数里不能有双引号。 */
function quote(arg) {
  if (arg.includes('"')) throw new Error(`参数里不能有双引号：${arg}`);
  return /^[\w./:\\,=-]+$/.test(arg) ? arg : `"${arg}"`;
}

/** Windows 上 fleet、pnpm 是命令行脚本，要经过命令解释器启动。返回退出是否成功和全部输出。 */
function run(command, args, timeoutSeconds) {
  const result = spawnSync([command, ...args.map(quote)].join(" "), {
    cwd: PROJECT_ROOT,
    shell: true,
    encoding: "utf8",
    timeout: timeoutSeconds * 1000,
    windowsHide: true,
  });
  return { ok: result.status === 0, output: `${result.stdout ?? ""}${result.stderr ?? ""}` };
}

const fleetStatuses = () => new Map(parseFleetList(run("fleet", ["ps"], 60).output).map((row) => [row.id, row.status]));

function findProductFile(site, slug) {
  const products = join(PROJECT_ROOT, "sites", site, "inbox", "products");
  if (!existsSync(products)) return undefined;
  for (const brand of readdirSync(products)) {
    const file = join(products, brand, slug, "product.json");
    if (existsSync(file)) return toPosix(relative(PROJECT_ROOT, file));
  }
  return undefined;
}

// ---- 命令 ----

/** 派一份任务书，记进账本。看板上的标题取任务书第一行，双引号换成全角的。 */
function dispatchBrief(options, path) {
  const brief = readBrief(readFileSync(path, "utf8"), options.site);
  const title = brief.title.replaceAll('"', "”");
  const args = ["run", "--role", brief.role, "--title", title, "--timeout", String(options.timeout ?? brief.timeout)];
  if (options.pool !== undefined) args.push("--pool", options.pool);
  args.push("--prompt-file", path);
  const { output } = run("fleet", args, 90);
  const id = /^(w[a-z0-9]{5})\b/m.exec(output)?.[1];
  if (id === undefined) {
    say(`派不出去：${title}\n${indent(output)}`);
    return;
  }
  appendLine(
    ledger(options.site).lanes,
    JSON.stringify({ id, ...brief, title, brief: toPosix(relative(PROJECT_ROOT, path)), at: now() }),
  );
  say(`${id}  ${title}`);
}

function dispatch(options) {
  if (options.positional.length === 0) throw new Error("缺少任务书");
  for (const file of options.positional) dispatchBrief(options, resolve(file));
}

/** 验收收一款：给编号时先摘回报；有资料文件就检查，合格就入库并排进复核名单。 */
function accept(options, targets) {
  const { site } = options;
  const files = ledger(site);
  const lanes = readJsonl(files.lanes);
  for (const target of targets) {
    const byId = /^w[a-z0-9]{5}$/.test(target);
    const lane = byId ? lanes.findLast((entry) => entry.id === target) : laneForSlug(lanes, target);
    if (byId && lane === undefined) {
      say(`== ${target}：账上没有这一路（不是用 round.mjs 派的）`);
      continue;
    }
    if (lane !== undefined && lane.kind !== "product") {
      say(`== ${lane.id} ${lane.title}：不是收一款，回报由主会话自己看（fleet show ${lane.id}）`);
      continue;
    }
    const slug = lane?.slug ?? target;
    const file = lane?.file ?? findProductFile(site, slug);
    say(`== ${lane?.id ?? "—"} ${slug}`);
    if (byId) {
      const show = run("fleet", ["show", target], 60).output;
      const summary = reportExcerpt(show, "SUMMARY");
      const blocked = reportExcerpt(show, "BLOCKED");
      if (summary !== "") say(`   回报：${summary}`);
      if (blocked !== "" && !/^(无|没有|none)/i.test(blocked)) say(`   卡住：${blocked}`);
    }
    if (file === undefined || !existsSync(join(PROJECT_ROOT, file))) {
      say("   没有资料文件");
      continue;
    }
    const check = run("pnpm", ["-s", "wiki", "check", "--site", site, "--file", file], 180).output;
    const lines = check.split(/\r?\n/).filter((line) => line.trim() !== "" && !line.startsWith("共"));
    say(indent(lines.slice(0, 8).join("\n")));
    if (!passedCheck(check)) continue;
    const ingest = run("pnpm", ["-s", "wiki", "ingest", "--site", site, "--file", file], 300).output;
    if (/入库 1 个/.test(ingest)) {
      appendLine(files.queue, JSON.stringify({ slug, file, at: now() }));
      say("   已入库，排进复核名单");
    } else {
      say(`   入库没成：\n${indent(ingest)}`);
    }
  }
}

/** 限定时间里等这个站账上的苦工：新结束的收一款自动验收，其他的列出来等主会话看。 */
function watch(options) {
  const files = ledger(options.site);
  const deadline = Date.now() + Number(options.seconds ?? 500) * 1000;
  const processed = new Set(readLines(files.processed));
  for (;;) {
    const lanes = new Map(readJsonl(files.lanes).map((lane) => [lane.id, lane]));
    const rows = parseFleetList(run("fleet", ["ps"], 60).output).filter((row) => lanes.has(row.id));
    for (const row of rows) {
      // 续接以后同一路会再结束一次，时长不同，按编号加时长认。
      const key = `${row.id} ${row.duration}`;
      if (isRunning(row.status) || processed.has(key)) continue;
      processed.add(key);
      appendLine(files.processed, key);
      say(`-- ${row.id} ${row.status} ${row.duration} ${row.title}`);
      if (lanes.get(row.id)?.kind === "product") accept(options, [row.id]);
    }
    const running = rows.filter((row) => isRunning(row.status)).map((row) => row.id);
    if (running.length === 0) {
      say("这个站账上没有在跑的了");
      return;
    }
    const left = Math.floor((deadline - Date.now()) / 1000);
    if (left < 20) {
      say(`还有 ${String(running.length)} 路在跑：${running.join(" ")}`);
      return;
    }
    const wait = Math.min(60, left);
    run("fleet", ["wait", ...running, "--any", "--timeout", String(wait)], wait + 30);
  }
}

/** 这一轮每款到了哪一步：在跑、没有文件、文件不合格、文件合格待入库、已入库待复核、已入库已复核。 */
function status(options) {
  const { site } = options;
  const files = ledger(site);
  const lanes = readJsonl(files.lanes);
  if (lanes.length === 0) {
    say("账上还没有苦工（用 round.mjs dispatch 派的才记账）");
    return;
  }
  const statuses = fleetStatuses();
  const catalogOutput = run("pnpm", ["-s", "wiki", "status", "--site", site, "--format", "json"], 180).output;
  const catalog = JSON.parse(catalogOutput.slice(catalogOutput.indexOf("{")));
  const inCatalog = new Set(catalog.brands.flatMap((brand) => brand.slugs));
  const reviewed = new Set(lanes.filter((lane) => lane.kind === "review").flatMap((lane) => lane.slugs ?? []));
  const products = [
    ...new Map(lanes.filter((lane) => lane.kind === "product").map((lane) => [lane.slug, lane])).values(),
  ];
  const running = (lane) => isRunning(statuses.get(lane.id) ?? "");
  const hasFile = (lane) => existsSync(join(PROJECT_ROOT, lane.file));

  // 没入库的一次检查一批，比一款一款跑快得多。
  const verdicts = new Map();
  const toCheck = products.filter((lane) => !inCatalog.has(lane.slug) && !running(lane) && hasFile(lane));
  for (const batch of chunk(toCheck, 30)) {
    const args = ["-s", "wiki", "check", "--site", site, ...batch.flatMap((lane) => ["--file", lane.file])];
    for (const [file, verdict] of checkVerdicts(run("pnpm", args, 600).output)) verdicts.set(file, verdict);
  }

  const counts = new Map();
  for (const lane of products) {
    const state = running(lane)
      ? "在跑"
      : inCatalog.has(lane.slug)
        ? reviewed.has(lane.slug)
          ? "已入库、已复核"
          : "已入库、待复核"
        : !hasFile(lane)
          ? "没有文件"
          : verdicts.get(lane.file) === "合格"
            ? "文件合格、待入库"
            : "文件不合格";
    counts.set(state, (counts.get(state) ?? 0) + 1);
    say(`${lane.slug.padEnd(44)} ${state.padEnd(10)} ${lane.id}`);
  }
  say(
    `\n收一款 ${String(products.length)} 款：${[...counts].map(([state, count]) => `${state} ${String(count)}`).join("，")}`,
  );
  const others = lanes.filter((lane) => lane.kind !== "product" && running(lane));
  if (others.length > 0) say(`别的在跑：${others.map((lane) => `${lane.id} ${lane.title}`).join("；")}`);
  say(`等派复核的 ${String(pendingReviews(readJsonl(files.queue), lanes).length)} 款`);
}

/** 把入库后等复核的按批派出去，每批一路复核。 */
function review(options) {
  const { site } = options;
  const lanes = readJsonl(ledger(site).lanes);
  const pending = pendingReviews(readJsonl(ledger(site).queue), lanes);
  if (pending.length === 0) {
    say("没有等复核的");
    return;
  }
  let number = lanes.filter((lane) => lane.kind === "review").length + 1;
  for (const batch of chunk(pending, Number(options.size ?? 4))) {
    const [brief] = reviewBrief({
      site,
      files: batch.map((entry) => entry.file).join(","),
      name: `${site} 第 ${String(number)} 批`,
    });
    dispatchBrief(options, brief.path);
    number += 1;
  }
}

/** 复核意见发回最近一次收这一款的苦工，接着它原来的会话改。在跑的先不发。 */
function fix(options) {
  const [file] = options.positional;
  if (file === undefined) throw new Error("缺少意见文件");
  const fixes = JSON.parse(readFileSync(resolve(file), "utf8"));
  if (!Array.isArray(fixes)) throw new Error(`意见文件要写成数组：[{ "slug": 型号标识, "message": 要改什么 }]`);
  const files = ledger(options.site);
  const lanes = readJsonl(files.lanes);
  const statuses = fleetStatuses();
  const directory = join(files.directory, "fixes");
  mkdirSync(directory, { recursive: true });
  for (const [index, item] of fixes.entries()) {
    const lane = laneForSlug(lanes, item.slug);
    if (lane === undefined) {
      say(`找不到收 ${String(item.slug)} 的苦工`);
      continue;
    }
    if (isRunning(statuses.get(lane.id) ?? "")) {
      say(`${lane.id} ${item.slug}：还在跑，等它停下再发`);
      continue;
    }
    const messageFile = join(directory, `${lane.id}-${String(Date.now())}-${String(index)}.md`);
    writeFileSync(messageFile, `${String(item.message)}\n\n改完重新跑检查命令，合格后回报。\n`);
    const { ok, output } = run("fleet", ["send", lane.id, "--timeout", "15", "--prompt-file", messageFile], 60);
    say(
      ok
        ? `${lane.id} ${item.slug}：已发回`
        : `发送失败 ${lane.id} ${item.slug}：${output.trim().split(/\r?\n/)[0] ?? ""}`,
    );
  }
}

const COMMANDS = {
  dispatch,
  watch,
  accept: (options) => {
    accept(options, options.positional);
  },
  status,
  review,
  fix,
};

function parseArgs(argv) {
  const [command, ...rest] = argv;
  if (command === undefined || !Object.hasOwn(COMMANDS, command)) throw new Error(USAGE);
  const options = { command, positional: [] };
  for (let index = 0; index < rest.length; index += 1) {
    const arg = rest[index];
    if (!arg.startsWith("--")) {
      options.positional.push(arg);
      continue;
    }
    const value = rest[index + 1];
    if (value === undefined || value.startsWith("--")) throw new Error(`${arg} 后面要跟一个值`);
    options[arg.slice(2)] = value;
    index += 1;
  }
  if (options.site === undefined) throw new Error("缺少 --site");
  if (!existsSync(join(PROJECT_ROOT, "sites", options.site, "category.json"))) {
    throw new Error(`没有这个站：sites/${options.site}/category.json 不存在`);
  }
  return options;
}

try {
  const options = parseArgs(process.argv.slice(2));
  COMMANDS[options.command](options);
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
  process.exitCode = 1;
}
