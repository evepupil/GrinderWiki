import path from "node:path";
import type { Lane } from "./types.js";

// 翻译这一轮的工作文件放哪：都在 .fleet/translate/<站点>/ 下，不进 git。
// 账本记派出去的每一路和每次验收；每种语言一个文件夹，放待翻的稿子、苦工交回的稿子和任务书。

export interface TranslateLayout {
  readonly ledgerDirectory: string;
  /** 每派一路苦工一行。 */
  readonly lanesFile: string;
  /** 每次验收一行。 */
  readonly outcomesFile: string;
  /** watch 处理过的结束记录，免得同一次结束处理两遍。 */
  readonly processedFile: string;
  workDirectory(locale: string): string;
  /** 待翻的稿子：原文里还没翻的那部分。 */
  sourceFile(locale: string, lane: Lane): string;
  /** 苦工交回的稿子。 */
  resultFile(locale: string, lane: Lane): string;
  briefFile(locale: string, name: Lane): string;
  /** 复核任务书；复核的路不同，任务书也分开，几路复核可以同时跑。 */
  reviewBriefFile(locale: string, lanes: readonly Lane[]): string;
  /** 复核苦工对照用的数据原话对照表（原话、译文一对一对）。 */
  reviewValuesFile(locale: string): string;
  /** 发给原来那一路苦工的返工说明。 */
  fixFile(locale: string, lane: Lane, stamp: string): string;
}

export function createLayout(projectRoot: string, siteId: string): TranslateLayout {
  const ledgerDirectory = path.join(projectRoot, ".fleet", "translate", siteId);
  const workDirectory = (locale: string) => path.join(ledgerDirectory, locale);
  return {
    ledgerDirectory,
    lanesFile: path.join(ledgerDirectory, "lanes.jsonl"),
    outcomesFile: path.join(ledgerDirectory, "outcomes.jsonl"),
    processedFile: path.join(ledgerDirectory, "processed.txt"),
    workDirectory,
    sourceFile: (locale, lane) => path.join(workDirectory(locale), `${lane}.source.json`),
    resultFile: (locale, lane) => path.join(workDirectory(locale), `${lane}.result.json`),
    briefFile: (locale, name) => path.join(workDirectory(locale), `${name}.brief.md`),
    reviewBriefFile: (locale, lanes) => path.join(workDirectory(locale), `review-${lanes.join("-")}.brief.md`),
    reviewValuesFile: (locale) => path.join(workDirectory(locale), "review-values.json"),
    fixFile: (locale, lane, stamp) => path.join(workDirectory(locale), `${lane}.fix-${stamp}.md`),
  };
}
