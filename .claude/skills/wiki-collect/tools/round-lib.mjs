// 收数据一轮的纯逻辑：认任务书、读 fleet 的苦工列表、对账、分批、摘回报。
// 跑命令和读写文件都在 round.mjs 里，这里的函数只处理文字，方便测试。

/** 任务书标题里的种类 → 看板标题的前缀、苦工角色、默认超时分钟。 */
const KINDS = {
  收一款: { kind: "product", prefix: "收数据", role: "collector", timeout: 60 },
  列型号: { kind: "models", prefix: "列型号", role: "collector", timeout: 40 },
  找品牌: { kind: "brands", prefix: "找品牌", role: "collector", timeout: 40 },
  补品牌标志: { kind: "logos", prefix: "补标志", role: "collector", timeout: 40 },
  复核: { kind: "review", prefix: "复核", role: "reviewer", timeout: 40 },
};

const PRODUCT_FOLDER = /inbox[\\/]products[\\/]([a-z0-9][a-z0-9-]*)[\\/]([a-z0-9][a-z0-9-]*)[\\/]/;
const REVIEWED_FILE = /^- .*products[\\/][a-z0-9][a-z0-9-]*[\\/]([a-z0-9][a-z0-9-]*)[\\/]product\.json\s*$/gm;

/**
 * 读一份填好的任务书：种类、看板标题、角色、超时分钟；
 * 收一款的还有资料文件的位置（相对项目目录），复核的还有要查的型号。
 */
export function readBrief(text, site) {
  const heading = /^# 任务书：(.+?)（(.+)）\s*$/m.exec(text);
  if (heading === null)
    throw new Error("第一行不是「# 任务书：种类（名字）」，不像是 wiki-collect 的模板填出来的任务书");
  const [, label, name] = heading;
  const kind = KINDS[label];
  if (kind === undefined) throw new Error(`不认识的任务书种类：${label}`);
  const brief = { kind: kind.kind, title: `${kind.prefix}：${name}`, role: kind.role, timeout: kind.timeout };
  if (kind.kind === "product") {
    const folder = PRODUCT_FOLDER.exec(text);
    if (folder === null) throw new Error("收一款的任务书里找不到资料文件夹 inbox/products/<品牌标识>/<型号标识>/");
    const [, brand, slug] = folder;
    return { ...brief, slug, file: `sites/${site}/inbox/products/${brand}/${slug}/product.json` };
  }
  if (kind.kind === "review") return { ...brief, slugs: [...text.matchAll(REVIEWED_FILE)].map((match) => match[1]) };
  return brief;
}

/** fleet ps 的输出：每行编号、状态、角色、池、时长、标题，各列之间至少两个空格；表头和别的行跳过。 */
export function parseFleetList(output) {
  return output.split(/\r?\n/).flatMap((line) => {
    const cells = line.trim().split(/\s{2,}/);
    if (!/^w[a-z0-9]{5}$/.test(cells[0] ?? "")) return [];
    const [id, status = "", role = "", pool = "", duration = "", title = ""] = cells;
    return [{ id, status, role, pool, duration, title }];
  });
}

/** 还在排队或在干活；其余（完成、失败、取消）都算结束了。 */
export const isRunning = (status) => /^(工作中|排队中|启动中)/.test(status);

/** 最近一次派出的、收这一款的苦工。 */
export function laneForSlug(lanes, slug) {
  return lanes.filter((lane) => lane.kind === "product" && lane.slug === slug).at(-1);
}

/** 入库后排进复核名单、还没派过复核的型号；同一款排过几次只算一次，用最后一次的文件位置。 */
export function pendingReviews(queue, lanes) {
  const reviewed = new Set(lanes.filter((lane) => lane.kind === "review").flatMap((lane) => lane.slugs ?? []));
  const latest = new Map();
  for (const entry of queue) latest.set(entry.slug, entry);
  return [...latest.values()].filter((entry) => !reviewed.has(entry.slug));
}

export function chunk(items, size) {
  if (!Number.isInteger(size) || size < 1) throw new Error("每批几款要写正整数");
  const batches = [];
  for (let index = 0; index < items.length; index += size) batches.push(items.slice(index, index + size));
  return batches;
}

const REPORT_SECTIONS = ["SUMMARY", "FILES", "VERIFY", "SELF_REPORT", "BLOCKED"];

/** 从 fleet show 的回报里摘一段（例如 SUMMARY、BLOCKED），压成一行，太长截断。没有这一段返回空字符串。 */
export function reportExcerpt(show, section, limit = 300) {
  const body = show.slice(Math.max(0, show.lastIndexOf("最新回报")));
  const start = body.search(new RegExp(`【${section}】|^${section}\\s*[:：]`, "m"));
  if (start === -1) return "";
  const rest = body.slice(start).replace(new RegExp(`^(【${section}】|${section}\\s*[:：])`), "");
  const others = REPORT_SECTIONS.filter((name) => name !== section)
    .map((name) => rest.search(new RegExp(`【${name}】|^${name}\\s*[:：]`, "m")))
    .filter((index) => index !== -1);
  const text = rest
    .slice(0, others.length > 0 ? Math.min(...others) : undefined)
    .replace(/\s+/g, " ")
    .trim();
  return text.length > limit ? `${text.slice(0, limit)}…` : text;
}

/** 检查命令的输出里，这份文件合格没有。 */
export const passedCheck = (output) => /^合格/m.test(output);

/** 一次检查多份文件时，每份的结论：文件位置 → 合格或不合格。位置按检查命令打印的写法（反斜杠换成正斜杠）。 */
export function checkVerdicts(output) {
  const verdicts = new Map();
  for (const match of output.matchAll(/^(合格|不合格)\s+(\S+?product\.json)/gm)) {
    verdicts.set(match[2].replace(/\\/g, "/"), match[1]);
  }
  return verdicts;
}
