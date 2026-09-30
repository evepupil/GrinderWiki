import type { WorkerRow } from "./fleet.js";
import { isRunning } from "./fleet.js";
import type { TranslateLayout } from "./layout.js";
import { LANES, LANE_LABELS, type Lane, type LaneRecord, type OutcomeRecord } from "./types.js";

// 这一轮翻译到哪一步了：每种语言的每一路，以及复核。

export interface StatusRow {
  readonly locale: string;
  readonly name: string;
  readonly state: string;
  readonly id: string;
}

export interface StatusInput {
  readonly layout: TranslateLayout;
  readonly lanes: readonly LaneRecord[];
  readonly outcomes: readonly OutcomeRecord[];
  readonly workers: readonly WorkerRow[];
  readonly fileExists: (file: string) => boolean;
  /** 只看这种语言；不写就是账上出现过的全部语言。 */
  readonly locale: string | undefined;
}

function latest<T extends { readonly at: string }>(items: readonly T[]): T | undefined {
  return items.reduce<T | undefined>(
    (last, item) => (last === undefined || item.at >= last.at ? item : last),
    undefined,
  );
}

function translationState(input: StatusInput, record: LaneRecord, lane: Lane): string {
  const running = input.workers.some((row) => row.id === record.id && isRunning(row.status));
  if (running) return "在跑";
  if (!input.fileExists(input.layout.resultFile(record.locale, lane))) return "没有交稿";
  const outcome = latest(
    input.outcomes.filter((item) => item.locale === record.locale && item.lane === lane && item.at >= record.at),
  );
  if (outcome === undefined) return "已交稿，待验收";
  return outcome.ok
    ? `已并入（新写或改动 ${String(outcome.changed)} 处，还没翻 ${String(outcome.stillMissing)} 处）`
    : `没通过（${String(outcome.problems.length)} 处要改，稿子在苦工那里，发回去改）`;
}

export function statusRows(input: StatusInput): StatusRow[] {
  const locales = [...new Set(input.lanes.map((record) => record.locale))].filter(
    (locale) => input.locale === undefined || locale === input.locale,
  );
  return locales.flatMap((locale) => {
    const mine = input.lanes.filter((record) => record.locale === locale);
    const rows: StatusRow[] = [];
    for (const lane of LANES) {
      const record = latest(mine.filter((item) => item.kind === lane));
      if (record === undefined) continue;
      rows.push({ locale, name: LANE_LABELS[lane], state: translationState(input, record, lane), id: record.id });
    }
    const review = latest(mine.filter((item) => item.kind === "review"));
    if (review !== undefined) {
      const running = input.workers.some((row) => row.id === review.id && isRunning(row.status));
      rows.push({
        locale,
        name: "复核",
        state: running ? "在跑" : "已交回，看意见（translate issues）",
        id: review.id,
      });
    }
    return rows;
  });
}
