import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type { TranslateLayout } from "./layout.js";
import { isLaneRecord, isOutcomeRecord, type Lane, type LaneRecord, type OutcomeRecord } from "./types.js";

// 账本：一行一条 JSON，只追加不改。派了哪些苦工、验收过几次，随时能对账。

export function readLines(file: string): string[] {
  return existsSync(file) ? readFileSync(file, "utf8").split(/\r?\n/).filter(Boolean) : [];
}

export function appendLine(file: string, line: string): void {
  mkdirSync(path.dirname(file), { recursive: true });
  appendFileSync(file, `${line}\n`);
}

function readRecords<T>(file: string, guard: (value: unknown) => value is T): T[] {
  return readLines(file).map((line, index) => {
    const value: unknown = JSON.parse(line);
    if (!guard(value)) throw new Error(`账本 ${file} 第 ${String(index + 1)} 行的格式不对`);
    return value;
  });
}

export const readLanes = (layout: TranslateLayout): LaneRecord[] => readRecords(layout.lanesFile, isLaneRecord);
export const readOutcomes = (layout: TranslateLayout): OutcomeRecord[] =>
  readRecords(layout.outcomesFile, isOutcomeRecord);

export function recordLane(layout: TranslateLayout, record: LaneRecord): void {
  appendLine(layout.lanesFile, JSON.stringify(record));
}

export function recordOutcome(layout: TranslateLayout, record: OutcomeRecord): void {
  appendLine(layout.outcomesFile, JSON.stringify(record));
}

/** 最近一次派出的翻译那一路（不含复核）。 */
export function latestLane(records: readonly LaneRecord[], locale: string, lane: Lane): LaneRecord | undefined {
  return records.filter((record) => record.locale === locale && record.kind === lane).at(-1);
}

/** 最近一次验收。 */
export function latestOutcome(
  records: readonly OutcomeRecord[],
  locale: string,
  lane: Lane,
): OutcomeRecord | undefined {
  return records.filter((record) => record.locale === locale && record.lane === lane).at(-1);
}
