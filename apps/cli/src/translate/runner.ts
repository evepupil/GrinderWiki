import { spawnSync } from "node:child_process";

// 跑外部命令（fleet、pnpm）。测试时换成假的，不真的去跑。

export interface CommandResult {
  readonly ok: boolean;
  /** 标准输出加标准错误。 */
  readonly output: string;
}

export interface CommandOptions {
  readonly cwd: string;
  readonly timeoutSeconds: number;
}

export type CommandRunner = (command: string, args: readonly string[], options: CommandOptions) => CommandResult;

/** 参数原样传给命令；带空格、中文或别的符号的加引号。经过命令解释器，参数里不能有双引号。 */
export function quoteArgument(argument: string): string {
  if (argument.includes('"')) throw new Error(`参数里不能有双引号：${argument}`);
  return /^[\w./:\\,=-]+$/.test(argument) ? argument : `"${argument}"`;
}

/** Windows 上 fleet、pnpm 是命令行脚本，要经过命令解释器启动。 */
export const runCommand: CommandRunner = (command, args, options) => {
  const result = spawnSync([command, ...args.map(quoteArgument)].join(" "), {
    cwd: options.cwd,
    shell: true,
    encoding: "utf8",
    timeout: options.timeoutSeconds * 1000,
    windowsHide: true,
  });
  return { ok: result.status === 0, output: `${result.stdout}${result.stderr}` };
};
