import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { findProjectRoot } from "../site-config.js";
import type { CommandResult, CommandRunner } from "./runner.js";
import type { DispatchRequest, Fleet, WorkerRow } from "./fleet.js";

// 翻译工具的测试用的假货：临时目录、假的 fleet、假的命令执行。

export function temporaryDirectory(): string {
  return mkdtempSync(path.join(tmpdir(), "wiki-translate-"));
}

export interface ExtraLocale {
  readonly code: string;
  readonly tag: string;
  readonly label: string;
  /** false：站点配置里写「暂不上线」。 */
  readonly published?: boolean;
}

/**
 * 一个最小的项目：样例站的站点配置（可以多开几种语言）和品类定义、翻译 skill 自带的模板和语言档案、一份模板英语文字。
 */
export function exampleProject(extraLocales: readonly ExtraLocale[] = []): string {
  const real = findProjectRoot();
  const root = temporaryDirectory();
  mkdirSync(path.join(root, "sites", "example"), { recursive: true });
  cpSync(path.join(real, "sites", "example", "category.json"), path.join(root, "sites", "example", "category.json"));
  const site = JSON.parse(readFileSync(path.join(real, "sites", "example", "site.json"), "utf8")) as {
    locales: Record<string, unknown>[];
  };
  for (const locale of extraLocales) site.locales.push({ ...locale, units: "metric" });
  writeFileSync(path.join(root, "sites", "example", "site.json"), JSON.stringify(site));
  cpSync(
    path.join(real, ".claude", "skills", "wiki-translate"),
    path.join(root, ".claude", "skills", "wiki-translate"),
    { recursive: true },
  );
  mkdirSync(path.join(root, "apps", "site", "src", "locales"), { recursive: true });
  writeFileSync(
    path.join(root, "apps", "site", "src", "locales", "en.json"),
    JSON.stringify({ nav: { brands: "Brands", home: "{site} home" } }),
  );
  return root;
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
