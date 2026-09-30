import { describe, expect, it } from "vitest";
import { createLayout } from "./layout.js";
import { statusRows } from "./status.js";
import { worker } from "./test-support.js";
import type { LaneRecord, OutcomeRecord } from "./types.js";

const layout = createLayout("C:/p", "demo");
const record = (id: string, kind: LaneRecord["kind"], at: string, locale = "zh"): LaneRecord => ({
  id,
  locale,
  kind,
  lanes: kind === "review" ? ["ui"] : [kind],
  title: "t",
  brief: "b",
  at,
});
const outcome = (lane: OutcomeRecord["lane"], ok: boolean, at: string): OutcomeRecord => ({
  locale: "zh",
  lane,
  ok,
  changed: 5,
  stillMissing: 1,
  problems: ok ? [] : ["x", "y"],
  at,
});

describe("statusRows", () => {
  it("tells where each lane is: running, no draft, waiting, merged, rejected", () => {
    const lanes = [
      record("w0001a", "ui", "2026-10-01T00:00:00Z"),
      record("w0002a", "site", "2026-10-01T00:00:00Z"),
      record("w0003a", "values", "2026-10-01T00:00:00Z"),
    ];
    const drafts = new Set([layout.resultFile("zh", "site"), layout.resultFile("zh", "values")]);
    const rows = statusRows({
      layout,
      lanes,
      outcomes: [outcome("values", false, "2026-10-01T01:00:00Z")],
      workers: [worker("w0001a", "工作中"), worker("w0002a", "已完成"), worker("w0003a", "已完成")],
      fileExists: (file) => drafts.has(file),
      locale: undefined,
    });
    expect(rows.map((row) => [row.name, row.state])).toEqual([
      ["模板界面文字", "在跑"],
      ["站点文字", "已交稿，待验收"],
      ["数据原话", "没通过（2 处要改，稿子在苦工那里，发回去改）"],
    ]);
  });

  it("only counts outcomes that came after the latest dispatch", () => {
    const rows = statusRows({
      layout,
      lanes: [record("w0001a", "ui", "2026-10-01T05:00:00Z")],
      outcomes: [outcome("ui", true, "2026-10-01T01:00:00Z")],
      workers: [worker("w0001a", "已完成")],
      fileExists: () => true,
      locale: undefined,
    });
    expect(rows[0]?.state).toBe("已交稿，待验收");
    const merged = statusRows({
      layout,
      lanes: [record("w0001a", "ui", "2026-10-01T00:00:00Z")],
      outcomes: [outcome("ui", true, "2026-10-01T01:00:00Z")],
      workers: [worker("w0001a", "已完成")],
      fileExists: () => true,
      locale: undefined,
    });
    expect(merged[0]?.state).toBe("已并入（新写或改动 5 处，还没翻 1 处）");
  });

  it("shows the review and can be limited to one language", () => {
    const lanes = [
      record("w0001a", "ui", "2026-10-01T00:00:00Z"),
      record("w0009a", "review", "2026-10-01T02:00:00Z"),
      record("w0002b", "ui", "2026-10-01T00:00:00Z", "ja"),
    ];
    const all = statusRows({
      layout,
      lanes,
      outcomes: [],
      workers: [worker("w0009a", "已完成")],
      fileExists: () => false,
      locale: undefined,
    });
    expect(all.map((row) => `${row.locale}:${row.name}`)).toEqual(["zh:模板界面文字", "zh:复核", "ja:模板界面文字"]);
    expect(all[1]?.state).toContain("看意见");
    const only = statusRows({ layout, lanes, outcomes: [], workers: [], fileExists: () => false, locale: "ja" });
    expect(only.map((row) => row.locale)).toEqual(["ja"]);
  });
});
