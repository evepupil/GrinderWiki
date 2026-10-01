import { mkdirSync, writeFileSync, existsSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { dispatchPlans } from "./dispatch.js";
import { createLayout } from "./layout.js";
import { readLanes, recordLane } from "./ledger.js";
import type { LanePlan } from "./plan.js";
import { fakeFleet, temporaryDirectory, worker } from "./test-support.js";

function setup() {
  const root = temporaryDirectory();
  const layout = createLayout(root, "demo");
  const plan = (lane: LanePlan["lane"]): LanePlan => ({
    lane,
    count: 3,
    stale: 0,
    sourceFile: layout.sourceFile("zh", lane),
    resultFile: layout.resultFile("zh", lane),
    briefFile: layout.briefFile("zh", lane),
    title: `翻译：${lane}`,
    timeoutMinutes: 30,
  });
  mkdirSync(layout.workDirectory("zh"), { recursive: true });
  return { root, layout, plan };
}

const now = () => new Date("2026-10-01T02:00:00Z");

describe("dispatchPlans", () => {
  it("dispatches each lane to a worker, records it, and clears last round's stale result", () => {
    const { root, layout, plan } = setup();
    const ui = plan("ui");
    writeFileSync(ui.resultFile, "{}");
    const fleet = fakeFleet();
    const result = dispatchPlans({
      projectRoot: root,
      layout,
      fleet,
      locale: "zh",
      plans: [ui, plan("values")],
      pool: "luna",
      timeoutMinutes: undefined,
      now,
    });
    expect(result.dispatched).toEqual([
      { lane: "ui", id: "wa0001" },
      { lane: "values", id: "wa0002" },
    ]);
    expect(fleet.dispatched[0]).toMatchObject({ role: "worker", pool: "luna", timeoutMinutes: 30, title: "翻译：ui" });
    expect(existsSync(ui.resultFile)).toBe(false);
    expect(readLanes(layout)).toEqual([
      {
        id: "wa0001",
        locale: "zh",
        kind: "ui",
        lanes: ["ui"],
        title: "翻译：ui",
        brief: ".fleet/translate/demo/zh/ui.brief.md",
        at: "2026-10-01T02:00:00.000Z",
      },
      expect.objectContaining({ id: "wa0002", kind: "values" }),
    ]);
  });

  it("does not dispatch a lane whose last worker is still running", () => {
    const { root, layout, plan } = setup();
    recordLane(layout, {
      id: "wrun01",
      locale: "zh",
      kind: "site",
      lanes: ["site"],
      title: "t",
      brief: "b",
      at: "2026-10-01T01:00:00.000Z",
    });
    const fleet = fakeFleet();
    fleet.rows = [worker("wrun01", "工作中")];
    const site = plan("site");
    writeFileSync(site.resultFile, "{}");
    const result = dispatchPlans({
      projectRoot: root,
      layout,
      fleet,
      locale: "zh",
      plans: [site],
      pool: undefined,
      timeoutMinutes: undefined,
      now,
    });
    expect(result.dispatched).toEqual([]);
    expect(result.notDispatched).toEqual([{ lane: "site", reason: "上一个苦工 wrun01 还在跑" }]);
    expect(fleet.dispatched).toEqual([]);
    // 还在跑的苦工正在写这份稿子，不能删。
    expect(existsSync(site.resultFile)).toBe(true);
  });

  it("uses the timeout given on the command line and reports a dispatch that failed", () => {
    const { root, layout, plan } = setup();
    const fleet = fakeFleet();
    fleet.ids = [];
    const result = dispatchPlans({
      projectRoot: root,
      layout,
      fleet,
      locale: "zh",
      plans: [plan("ui")],
      pool: undefined,
      timeoutMinutes: 90,
      now,
    });
    expect(fleet.dispatched[0]?.timeoutMinutes).toBe(90);
    expect(result.notDispatched).toEqual([{ lane: "ui", reason: "fleet 没派出去：排队失败" }]);
    expect(readLanes(layout)).toEqual([]);
    expect(path.basename(layout.lanesFile)).toBe("lanes.jsonl");
  });
});
