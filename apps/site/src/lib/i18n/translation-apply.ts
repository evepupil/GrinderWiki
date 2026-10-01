import type { MessageTree } from "@/lib/site/schema";
import { lookupEntry, mergeMessages } from "./messages";
import { checkTranslation } from "./translation-check";
import { recordSources } from "./translation-sources";
import { missingValuePhrases, type ValuePhrase } from "./value-phrases";

// 把苦工交来的译文并进这种语言的译文文件：先合并、再逐句对照原文检查，没有问题才算数。
// 苦工只写自己那一份稿子，不碰正式的译文文件；并入的时候在这里一次查清，坏稿子进不了文件。
// 三路稿子：模板界面文字（ui）、站点文字（site）、数据原话对照表（values）。
// 并入界面文字、站点文字时，同时记下这几句是照哪句原文翻的（来源记录，见 translation-sources.ts），原文以后被改了能查出过期。

export type TranslationLane = "ui" | "site" | "values";

export interface ApplyInput {
  lane: TranslationLane;
  /** 这种语言的语言标签，例如 zh-CN，解析句式时按它的单复数规则。 */
  tag: string;
  /** 原文：模板界面文字用模板的英语，站点文字用站点默认语言的文字；数据原话这一路用不到。 */
  source: MessageTree;
  /** 译文可以写的全部句子：站点文字的译文也可以改写模板里的句子。 */
  known: MessageTree;
  /** 这种语言现在的译文文件内容；还没有文件时是空的。 */
  current: MessageTree;
  /** 这种语言现在的来源记录（translated-from 里的文件内容）；还没有时是空的。 */
  ledger: MessageTree;
  /** 苦工交来的稿子，还没检查过。 */
  result: unknown;
  /** 数据里的原话清单，数据原话这一路用。 */
  phrases: readonly ValuePhrase[];
}

export interface ApplyOutcome {
  ok: boolean;
  /** 必须改的问题；有问题就不并入。 */
  problems: string[];
  /** 只提醒，不拦。 */
  warnings: string[];
  /** 并入后的整份译文，键按原文的顺序排好；不成功时是空的。 */
  merged: MessageTree;
  /** 并入后的来源记录：这次交来的每一句都记上了是照哪句原文翻的；数据原话这一路和不成功时，没有变化。 */
  sources: MessageTree;
  /** 这次新写或改动的句数（数据原话是条数）。 */
  changed: number;
  /** 并入后还没翻的句数（数据原话是条数）。 */
  stillMissing: number;
}

type Entry = MessageTree[string];

function isTree(value: unknown): value is MessageTree {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function failure(problems: string[], ledger: MessageTree): ApplyOutcome {
  return { ok: false, problems, warnings: [], merged: {}, sources: ledger, changed: 0, stillMissing: 0 };
}

/** 按字符编码排序，不受语言和系统设置影响。 */
function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function applyTranslation(input: ApplyInput): ApplyOutcome {
  if (!isTree(input.result)) return failure(["交来的不是一个 JSON 对象（最外层要写成 { … }）"], input.ledger);
  return input.lane === "values" ? applyValues(input, input.result) : applyMessages(input, input.result);
}

// ---- 界面文字和站点文字 ----

/** 一句话、几段话算一处；整组的递归数下去。 */
function leaves(tree: MessageTree, path: readonly string[] = []): { path: string[]; value: Entry }[] {
  return Object.entries(tree).flatMap(([key, value]) =>
    isTree(value) ? leaves(value, [...path, key]) : [{ path: [...path, key], value }],
  );
}

function sameEntry(a: Entry | undefined, b: Entry | undefined): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** 译文文件里的键按原文的顺序排，原文没有的（单位、国家写法这类各语言自己定的）接在后面，保持原来的先后。 */
export function orderLike(reference: MessageTree, tree: MessageTree): MessageTree {
  const inReference = Object.keys(reference).filter((key) => key in tree);
  const others = Object.keys(tree).filter((key) => !(key in reference));
  const ordered: Record<string, Entry> = {};
  for (const key of [...inReference, ...others]) {
    const value = tree[key];
    if (value === undefined) continue;
    const original = reference[key];
    ordered[key] = isTree(value) && isTree(original) ? orderLike(original, value) : value;
  }
  return ordered;
}

/** 译文一字不差地照抄了较长的英语原文：多半是没翻。单位、品牌名这类短的不提醒。 */
const COPIED_MIN_LENGTH = 12;

function applyMessages(input: ApplyInput, result: MessageTree): ApplyOutcome {
  if ("values" in result) return failure(["values 组不在这一路写：数据原话有专门的一路"], input.ledger);
  const merged = mergeMessages(input.current, result);
  const report = checkTranslation(input.source, merged, input.tag, input.known);
  if (report.problems.length > 0) return failure(report.problems, input.ledger);

  const warnings: string[] = [];
  let changed = 0;
  const delivered = leaves(result);
  for (const { path, value } of delivered) {
    if (!sameEntry(lookupEntry(input.current, path), value)) changed += 1;
    const original = lookupEntry(input.known, path);
    const free = path[0] === "units" || (path[0] === "countries" && path[1] === "inSentence");
    if (!free && typeof value === "string" && value === original && value.length >= COPIED_MIN_LENGTH) {
      warnings.push(`${path.join(".")}：和英语原文一模一样，像是没翻`);
    }
    if (typeof value === "string" && value.trim() === "") warnings.push(`${path.join(".")}：是空的`);
  }
  return {
    ok: true,
    problems: [],
    warnings,
    merged: orderLike(input.source, merged),
    sources: recordSources(
      input.source,
      input.ledger,
      delivered.map((leaf) => leaf.path),
    ),
    changed,
    stillMissing: report.missing.length,
  };
}

// ---- 数据原话对照表 ----

function digitRuns(text: string): string[] {
  return text.match(/\d+/g) ?? [];
}

/** 原话里的数字在译文里不见了的那几个（逗号、小数点的写法不同不算，12.5 写成 12,5 两边都是 12 和 5）。 */
function lostDigits(original: string, translated: string): string[] {
  const remaining = digitRuns(translated);
  const lost: string[] = [];
  for (const run of digitRuns(original)) {
    const at = remaining.indexOf(run);
    if (at === -1) lost.push(run);
    else remaining.splice(at, 1);
  }
  return lost;
}

function applyValues(input: ApplyInput, result: MessageTree): ApplyOutcome {
  const known = new Set(input.phrases.map((phrase) => phrase.value));
  const problems: string[] = [];
  const warnings: string[] = [];
  for (const [original, translated] of Object.entries(result)) {
    if (!known.has(original)) problems.push(`「${original}」不是数据里的原话（键要一字不改地照抄原话）`);
    else if (typeof translated !== "string") problems.push(`「${original}」的译文要写成一句话`);
    else if (translated.trim() === "") problems.push(`「${original}」的译文是空的`);
    else {
      const lost = lostDigits(original, translated);
      if (lost.length > 0) warnings.push(`「${original}」里的数字 ${lost.join("、")} 在译文里不见了，确认是不是有意的`);
    }
  }
  if (problems.length > 0) return failure(problems, input.ledger);

  const existing = input.current["values"];
  const before = isTree(existing) ? existing : {};
  const table = { ...before, ...result };
  const values = Object.fromEntries(Object.entries(table).sort(([a], [b]) => compareText(a, b)));
  const changed = Object.entries(result).filter(([original, translated]) => before[original] !== translated).length;
  return {
    ok: true,
    problems: [],
    warnings,
    merged: { ...input.current, values },
    sources: input.ledger,
    changed,
    stillMissing: missingValuePhrases(input.phrases, values).length,
  };
}
