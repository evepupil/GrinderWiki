import { runCommand, type CommandResult, type CommandRunner } from "./runner.js";

// 和 fleet（派苦工的服务）打交道：派活、看现状、等结束、看回报、接着原来的会话发消息。
// 读输出的几个函数是纯文字处理，单独导出方便测试。

export interface WorkerRow {
  readonly id: string;
  readonly status: string;
  readonly role: string;
  readonly pool: string;
  readonly duration: string;
  readonly title: string;
}

/** fleet ps 的输出：每行编号、状态、角色、池、时长、标题，各列之间至少两个空格；表头和别的行跳过。 */
export function parseFleetList(output: string): WorkerRow[] {
  return output.split(/\r?\n/).flatMap((line) => {
    const cells = line.trim().split(/\s{2,}/);
    const id = cells[0] ?? "";
    if (!/^w[a-z0-9]{5}$/.test(id)) return [];
    const [, status = "", role = "", pool = "", duration = "", title = ""] = cells;
    return [{ id, status, role, pool, duration, title }];
  });
}

/** 还在排队或在干活；其余（完成、失败、取消）都算结束了。 */
export function isRunning(status: string): boolean {
  return /^(工作中|排队中|启动中)/.test(status);
}

/** 派活命令输出里的苦工编号。 */
export function parseWorkerId(output: string): string | undefined {
  return /^(w[a-z0-9]{5})\b/m.exec(output)?.[1];
}

const REPORT_SECTIONS = ["SUMMARY", "FILES", "VERIFY", "SELF_REPORT", "BLOCKED"];

/** 从 fleet show 的回报里摘一段（例如 SUMMARY、BLOCKED），压成一行，太长截断。没有这一段返回空字符串。 */
export function reportExcerpt(show: string, section: string, limit = 300): string {
  const body = show.slice(Math.max(0, show.lastIndexOf("最新回报")));
  const start = body.search(new RegExp(`【${section}】|^${section}\\s*[:：]`, "m"));
  if (start === -1) return "";
  const rest = body.slice(start).replace(new RegExp(`^(【${section}】|${section}\\s*[:：])`), "");
  const others = REPORT_SECTIONS.filter((name) => name !== section)
    .map((name) => rest.search(new RegExp(`【${name}】|^${name}\\s*[:：]`, "m")))
    .filter((index) => index !== -1);
  const text = rest
    .slice(0, others.length > 0 ? Math.min(...others) : undefined)
    .replace(/\s+/g, " ")
    .trim();
  return text.length > limit ? `${text.slice(0, limit)}…` : text;
}

export interface DispatchRequest {
  readonly role: string;
  readonly title: string;
  readonly timeoutMinutes: number;
  readonly pool: string | undefined;
  readonly promptFile: string;
}

export interface Fleet {
  /** 派一个苦工；派出去了返回编号，没派出去返回 undefined 和 fleet 的原话。 */
  dispatch(request: DispatchRequest): { id: string | undefined; output: string };
  /** 这个项目的苦工现状。 */
  list(): readonly WorkerRow[];
  /** 最多等这么多秒，任何一个结束就返回。 */
  wait(ids: readonly string[], seconds: number): void;
  show(id: string): string;
  /** 取消还在跑的苦工；它的会话留着，取消后还能接着发消息。 */
  cancel(id: string): void;
  /** 接着原来的会话发一条消息（返工用）。 */
  send(id: string, promptFile: string, timeoutMinutes: number): CommandResult;
}

export function createFleet(cwd: string, run: CommandRunner = runCommand): Fleet {
  return {
    dispatch(request) {
      const args = ["run", "--role", request.role, "--title", request.title.replaceAll('"', "”")];
      args.push("--timeout", String(request.timeoutMinutes));
      if (request.pool !== undefined) args.push("--pool", request.pool);
      args.push("--prompt-file", request.promptFile);
      const { output } = run("fleet", args, { cwd, timeoutSeconds: 90 });
      return { id: parseWorkerId(output), output };
    },
    list() {
      return parseFleetList(run("fleet", ["ps"], { cwd, timeoutSeconds: 60 }).output);
    },
    wait(ids, seconds) {
      run("fleet", ["wait", ...ids, "--any", "--timeout", String(seconds)], { cwd, timeoutSeconds: seconds + 30 });
    },
    show(id) {
      return run("fleet", ["show", id], { cwd, timeoutSeconds: 60 }).output;
    },
    cancel(id) {
      run("fleet", ["cancel", id], { cwd, timeoutSeconds: 60 });
    },
    send(id, promptFile, timeoutMinutes) {
      return run("fleet", ["send", id, "--timeout", String(timeoutMinutes), "--prompt-file", promptFile], {
        cwd,
        timeoutSeconds: 60,
      });
    },
  };
}
