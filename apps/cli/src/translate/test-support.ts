import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import type { CommandResult, CommandRunner } from "./runner.js";
import type { DispatchRequest, Fleet, WorkerRow } from "./fleet.js";

// 翻译工具的测试用的假货：临时目录、假的 fleet、假的命令执行。

export function temporaryDirectory(): string {
  return mkdtempSync(path.join(tmpdir(), "wiki-translate-"));
}

export interface FakeFleet extends Fleet {
  readonly dispatched: DispatchRequest[];
  readonly sent: { id: string; promptFile: string }[];
  readonly cancelled: string[];
  rows: WorkerRow[];
  /** 派活时依次给出的苦工编号；用完以后派不出去。 */
  ids: string[];
  shows: Record<string, string>;
  sendResult: CommandResult;
}

export function worker(id: string, status: string, duration = "1分00秒"): WorkerRow {
  return { id, status, role: "实现", pool: "luna", duration, title: `苦工 ${id}` };
}

export function fakeFleet(): FakeFleet {
  const fleet: FakeFleet = {
    dispatched: [],
    sent: [],
    cancelled: [],
    rows: [],
    ids: ["wa0001", "wa0002", "wa0003", "wa0004"],
    shows: {},
    sendResult: { ok: true, output: "已发送" },
    dispatch(request) {
      fleet.dispatched.push(request);
      const id = fleet.ids.shift();
      return { id, output: id === undefined ? "排队失败" : `${id}\n已排队` };
    },
    list: () => fleet.rows,
    wait: () => undefined,
    show: (id) => fleet.shows[id] ?? "",
    cancel(id) {
      fleet.cancelled.push(id);
    },
    send(id, promptFile) {
      fleet.sent.push({ id, promptFile });
      return fleet.sendResult;
    },
  };
  return fleet;
}

export interface RecordedCall {
  readonly command: string;
  readonly args: readonly string[];
}

/** 假的命令执行：记下每次调用，按 respond 给的结果返回。 */
export function fakeRunner(respond: (call: RecordedCall) => CommandResult): {
  readonly run: CommandRunner;
  readonly calls: RecordedCall[];
} {
  const calls: RecordedCall[] = [];
  return {
    calls,
    run(command, args) {
      const call = { command, args };
      calls.push(call);
      return respond(call);
    },
  };
}

/** 命令行参数里 --名字 后面的值。 */
export function argAfter(args: readonly string[], name: string): string | undefined {
  const index = args.indexOf(name);
  return index === -1 ? undefined : args[index + 1];
}
