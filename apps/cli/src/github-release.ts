import { spawn } from "node:child_process";

// 调本地 gh CLI 查已有 Release 和发新版：直接传参数数组（shell: false），不做任何命令行字符串拼接；
// 子进程执行器可注入，单元测试用假执行器就能跑通全部逻辑和错误分支。

export interface GhCommandResult {
  readonly ok: boolean;
  readonly status: number | null;
  readonly stdout: string;
  readonly stderr: string;
  readonly errorCode?: string;
}

export interface GhRunOptions {
  readonly cwd: string;
}

export type GhRunner = (args: readonly string[], options: GhRunOptions) => Promise<GhCommandResult>;

/** 无 shell 拼接调用本地 gh；继承当前环境变量（包含本机代理配置）。 */
export const runGhCommand: GhRunner = (args, options) =>
  new Promise((resolve) => {
    const child = spawn("gh", args, {
      cwd: options.cwd,
      env: process.env,
      shell: false,
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString("utf8");
    });
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString("utf8");
    });
    child.on("error", (error: NodeJS.ErrnoException) => {
      resolve({
        ok: false,
        status: null,
        stdout,
        stderr: stderr || error.message,
        ...(error.code === undefined ? {} : { errorCode: error.code }),
      });
    });
    child.on("close", (code) => {
      resolve({ ok: code === 0, status: code, stdout, stderr });
    });
  });

function firstDetailLine(result: GhCommandResult): string {
  const combined = `${result.stderr}\n${result.stdout}`.trim();
  const first = combined.split(/\r?\n/).find((line) => line.trim().length > 0);
  return first?.trim() ?? "";
}

const AUTH_ERROR_PATTERN =
  /not logged into|gh auth login|authentication|unauthorized|bad credentials|HTTP 401|token.*expired|requires authentication|invalid oauth/i;
const EMPTY_REPO_PATTERN = /repository is empty|reference does not exist|failed to create tag|target.*not found/i;
const REPO_ACCESS_PATTERN =
  /could not resolve to a repository|HTTP 404|not found|HTTP 403|permission|forbidden|resource not accessible/i;
const DUPLICATE_TAG_PATTERN = /already exists/i;
const NETWORK_ERROR_PATTERN =
  /error connecting|dial tcp|no such host|connection refused|connection reset|timed? out|timeout|eof|tls|x509|proxy|network|HTTP 502|HTTP 503|HTTP 504|ECONNREFUSED|ECONNRESET|ETIMEDOUT|ENOTFOUND|EAI_AGAIN/i;

export function classifyGhError(result: GhCommandResult, githubRepo: string, tag?: string): string {
  if (result.errorCode === "ENOENT") {
    return "找不到 gh 命令行工具：请先安装 GitHub CLI（https://cli.github.com/）并运行 gh auth login";
  }
  const detail = firstDetailLine(result);
  const combined = `${result.stderr}\n${result.stdout}`;
  if (AUTH_ERROR_PATTERN.test(combined)) {
    return "还没登录 GitHub CLI 或登录凭证已失效：请先运行 gh auth login（或设置有效的 GH_TOKEN）";
  }
  if (NETWORK_ERROR_PATTERN.test(combined)) {
    return `连接 GitHub 失败（请检查网络或代理设置后重试）${detail === "" ? "" : `：${detail}`}`;
  }
  if (DUPLICATE_TAG_PATTERN.test(combined)) {
    return `GitHub Release 标签${tag === undefined ? "" : ` ${tag}`} 已存在：请换一个标签，或不传 --tag 让命令自动顺延序号`;
  }
  if (EMPTY_REPO_PATTERN.test(combined)) {
    return `GitHub 仓库 ${githubRepo} 还没有初始提交或默认分支：请先推送一次提交后再发布数据集`;
  }
  if (REPO_ACCESS_PATTERN.test(combined)) {
    return `无法访问 GitHub 仓库 ${githubRepo}（仓库不存在或当前账号没有权限）${detail === "" ? "" : `：${detail}`}`;
  }
  return `执行 gh 失败（退出码 ${String(result.status ?? "未知")}）${detail === "" ? "" : `：${detail}`}`;
}

/** 确认本地 gh 已安装且当前账号已登录，避免打完包才报错。 */
export async function ensureGhAuthenticated(gh: GhRunner, cwd: string): Promise<void> {
  const result = await gh(["auth", "status"], { cwd });
  if (result.ok) return;
  if (result.errorCode === "ENOENT") throw new Error(classifyGhError(result, ""));
  const combined = `${result.stderr}\n${result.stdout}`;
  if (NETWORK_ERROR_PATTERN.test(combined)) throw new Error(classifyGhError(result, ""));
  const detail = firstDetailLine(result);
  throw new Error(
    `还没登录 GitHub CLI 或登录状态异常：请先运行 gh auth login（或设置有效的 GH_TOKEN）${detail === "" ? "" : `；原因：${detail}`}`,
  );
}

/** 从远端读最近 100 个 Release 的标签，用于同天发版自动顺延序号及冲突预检。 */
export async function listReleaseTags(gh: GhRunner, cwd: string, githubRepo: string): Promise<string[]> {
  const result = await gh(["release", "list", "--repo", githubRepo, "--limit", "100", "--json", "tagName"], { cwd });
  if (!result.ok) throw new Error(classifyGhError(result, githubRepo));
  let parsed: unknown;
  try {
    parsed = JSON.parse(result.stdout) as unknown;
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`读取 GitHub Release 列表失败（输出不是合法的 JSON）：${reason}`, { cause: error });
  }
  if (!Array.isArray(parsed)) {
    throw new Error("读取 GitHub Release 列表失败：返回结果不是数组");
  }
  const items: readonly unknown[] = parsed;
  const tags: string[] = [];
  for (const item of items) {
    if (typeof item === "object" && item !== null && !Array.isArray(item)) {
      const tagName = (item as Record<string, unknown>)["tagName"];
      if (typeof tagName === "string") tags.push(tagName);
    }
  }
  return tags;
}

export interface CreateReleaseInput {
  readonly githubRepo: string;
  readonly tag: string;
  readonly title: string;
  readonly notes: string;
  readonly assetFiles: readonly string[];
}

export interface CreatedRelease {
  readonly tag: string;
  readonly url: string;
}

export async function createGithubRelease(
  gh: GhRunner,
  cwd: string,
  input: CreateReleaseInput,
): Promise<CreatedRelease> {
  const result = await gh(
    [
      "release",
      "create",
      input.tag,
      ...input.assetFiles,
      "--repo",
      input.githubRepo,
      "--title",
      input.title,
      "--notes",
      input.notes,
      "--latest",
    ],
    { cwd },
  );
  if (!result.ok) throw new Error(classifyGhError(result, input.githubRepo, input.tag));
  const urlMatch = /https:\/\/\S+\/releases\/tag\/\S+/.exec(result.stdout);
  const url = urlMatch?.[0] ?? `https://github.com/${input.githubRepo}/releases/tag/${encodeURIComponent(input.tag)}`;
  return { tag: input.tag, url };
}
