import { createHash } from "node:crypto";
import type { MessageTree } from "@/lib/site/schema";
import { lookupEntry } from "./messages";
import { isFreeForm } from "./translation-check";

// 译文来源记录：每句译文记住自己是照哪句原文翻的（原文的指纹），原文被改了而译文还是旧的，体检就能看出来，算「过期」。
// 记录放在译文文件旁边的 translated-from/<语言>.json，形状和原文一样，每句的位置上写指纹。
// 只由并入命令（apply-translation）和 baseline 命令写；没有记录的译文不算过期，只提醒一声。
// 数据原话不记：它的键就是原话本身，原话一改就是一条新的、没翻的。

type Entry = MessageTree[string];

interface Leaf {
  path: string[];
  value: Entry;
}

function isTree(value: unknown): value is MessageTree {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** 一句原文的指纹：原文改一个字，指纹就变。 */
export function fingerprint(entry: Entry): string {
  return createHash("sha1").update(JSON.stringify(entry)).digest("hex").slice(0, 10);
}

/** 原文里要记来源的每一处（一句话、几段话算一处，整组递归下去），各语言自己定的那几组不记。 */
function trackedLeaves(source: MessageTree, path: string[] = []): Leaf[] {
  return Object.entries(source).flatMap(([key, value]) => {
    const at = [...path, key];
    if (isFreeForm(at)) return [];
    return isTree(value) ? trackedLeaves(value, at) : [{ path: at, value }];
  });
}

function setLeaf(tree: MessageTree, path: readonly string[], value: string): void {
  let node: MessageTree = tree;
  for (const key of path.slice(0, -1)) {
    const existing = node[key];
    const next: MessageTree = isTree(existing) ? existing : {};
    node[key] = next;
    node = next;
  }
  const last = path.at(-1);
  if (last !== undefined) node[last] = value;
}

export interface SourceReport {
  /** 原文改过、译文还是旧的那几处。 */
  stale: string[][];
  /** 有译文、但没记过是照哪句原文翻的（手写或手改的译文）。 */
  unrecorded: string[][];
}

/** 对照原文、译文和来源记录：译文有、记录里的指纹和现在的原文对不上，就是过期。没翻的算漏翻，不在这里管。 */
export function checkSources(source: MessageTree, translated: MessageTree, ledger: MessageTree): SourceReport {
  const report: SourceReport = { stale: [], unrecorded: [] };
  for (const { path, value } of trackedLeaves(source)) {
    if (lookupEntry(translated, path) === undefined) continue;
    const recorded = lookupEntry(ledger, path);
    if (typeof recorded !== "string") report.unrecorded.push(path);
    else if (recorded !== fingerprint(value)) report.stale.push(path);
  }
  return report;
}

/**
 * 给这几处记上「照现在的原文翻的」；其余的记录原样保留，原文里已经没有的记录顺手去掉。
 * 结果的键按原文的顺序排。paths 里原文没有的（站点译文改写模板句子的那几处）跳过。
 */
export function recordSources(
  source: MessageTree,
  ledger: MessageTree,
  paths: readonly (readonly string[])[],
): MessageTree {
  const wanted = new Set(paths.map((path) => JSON.stringify(path)));
  const result: MessageTree = {};
  for (const { path, value } of trackedLeaves(source)) {
    const recorded = lookupEntry(ledger, path);
    const print = wanted.has(JSON.stringify(path)) ? fingerprint(value) : recorded;
    if (typeof print === "string") setLeaf(result, path, print);
  }
  return result;
}

/**
 * 确认现有译文都对得上现在的原文时用：给所有已有译文的地方记上现在的指纹。
 * only 是点连起来的路径前缀（例如 product.imageAlt），写了就只记这一处或这一组，别的过期的不被一并放过。
 */
export function baselineSources(
  source: MessageTree,
  translated: MessageTree,
  ledger: MessageTree,
  only?: string,
): MessageTree {
  const inScope = (path: readonly string[]): boolean => {
    if (only === undefined) return true;
    const name = path.join(".");
    return name === only || name.startsWith(`${only}.`);
  };
  const paths = trackedLeaves(source)
    .map((leaf) => leaf.path)
    .filter((path) => lookupEntry(translated, path) !== undefined && inScope(path));
  return recordSources(source, ledger, paths);
}
