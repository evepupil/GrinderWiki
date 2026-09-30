import { rmSync } from "node:fs";
import path from "node:path";
import { isRunning, type Fleet } from "./fleet.js";
import type { TranslateLayout } from "./layout.js";
import { latestLane, readLanes, recordLane } from "./ledger.js";
import type { LanePlan } from "./plan.js";
import type { Lane } from "./types.js";

// 派活：把拆好的每一路任务书派给苦工，记进账本。同一路上一个苦工还在跑就不重派。

export interface DispatchInput {
  readonly projectRoot: string;
  readonly layout: TranslateLayout;
  readonly fleet: Fleet;
  readonly locale: string;
  readonly plans: readonly LanePlan[];
  /** 点名的模型池；不写就让 fleet 按优先级挑。 */
  readonly pool: string | undefined;
  readonly timeoutMinutes: number | undefined;
  readonly now: () => Date;
}

export interface DispatchResult {
  readonly dispatched: readonly { readonly lane: Lane; readonly id: string }[];
  /** 没派出去的路和原因。 */
  readonly notDispatched: readonly { readonly lane: Lane; readonly reason: string }[];
}

export function dispatchPlans(input: DispatchInput): DispatchResult {
  const { layout, fleet, locale } = input;
  const running = new Set(
    fleet
      .list()
      .filter((row) => isRunning(row.status))
      .map((row) => row.id),
  );
  const dispatched: { lane: Lane; id: string }[] = [];
  const notDispatched: { lane: Lane; reason: string }[] = [];
  for (const plan of input.plans) {
    const last = latestLane(readLanes(layout), locale, plan.lane);
    if (last !== undefined && running.has(last.id)) {
      notDispatched.push({ lane: plan.lane, reason: `上一个苦工 ${last.id} 还在跑` });
      continue;
    }
    // 上一轮交回的稿子作废：这一轮只认新苦工交的，免得验收时把旧稿当成新稿并进去。
    rmSync(plan.resultFile, { force: true });
    const { id, output } = fleet.dispatch({
      role: "worker",
      title: plan.title,
      timeoutMinutes: input.timeoutMinutes ?? plan.timeoutMinutes,
      pool: input.pool,
      promptFile: plan.briefFile,
    });
    if (id === undefined) {
      notDispatched.push({ lane: plan.lane, reason: `fleet 没派出去：${output.trim().split(/\r?\n/)[0] ?? ""}` });
      continue;
    }
    recordLane(layout, {
      id,
      locale,
      kind: plan.lane,
      lanes: [plan.lane],
      title: plan.title,
      brief: path.relative(input.projectRoot, plan.briefFile).replaceAll("\\", "/"),
      at: input.now().toISOString(),
    });
    dispatched.push({ lane: plan.lane, id });
  }
  return { dispatched, notDispatched };
}
