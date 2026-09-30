import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

// 调 wrangler（Cloudflare 的命令行工具）把构建产物发到 Cloudflare Workers：只放静态文件，不写 Worker 代码。
// 登录用本机 wrangler 已有的登录（wrangler login），或环境变量 CLOUDFLARE_API_TOKEN；凭证不写进任何文件。

const require = createRequire(import.meta.url);

/** Workers 运行环境的日期版本；只放静态文件时不影响什么，升级时改这里。 */
export const COMPATIBILITY_DATE = "2026-09-30";

function wranglerEntry(): string {
  return path.join(path.dirname(require.resolve("wrangler/package.json")), "bin", "wrangler.js");
}

interface CommandResult {
  readonly status: number;
  readonly output: string;
}

/** 运行 wrangler，输出照常打到终端，同时收下来给后面读网址。 */
function runWrangler(args: readonly string[], cwd: string): Promise<CommandResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [wranglerEntry(), ...args], {
      cwd,
      env: { ...process.env, FORCE_COLOR: "0", WRANGLER_SEND_METRICS: "false" },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let output = "";
    const collect = (chunk: Buffer, stream: NodeJS.WriteStream) => {
      const text = chunk.toString("utf8");
      output += text;
      stream.write(text);
    };
    child.stdout.on("data", (chunk: Buffer) => {
      collect(chunk, process.stdout);
    });
    child.stderr.on("data", (chunk: Buffer) => {
      collect(chunk, process.stderr);
    });
    child.on("error", reject);
    child.on("close", (code) => {
      resolve({ status: code ?? 1, output });
    });
  });
}

export interface WorkerTarget {
  /** Worker 的名字，也是临时网址 <名字>.<账号子域>.workers.dev 的前缀。 */
  readonly name: string;
  /** 构建产物目录的绝对路径。 */
  readonly outDirectory: string;
  /** 已经接入 Cloudflare 的正式域名（只写主机名，例如 example.com）；还没接入时为空，只发到临时网址。 */
  readonly customDomain: string | null;
}

/**
 * wrangler 的配置：只有静态文件；找不到的网址回 404.html（带 404 状态码），网址结尾的斜杠按文件自动补；
 * 临时网址和每个版本的预览网址都打开（它们靠 _headers 加了不收录）；正式域名接入后作为自定义域名绑上。
 */
export function workerConfig(target: WorkerTarget): object {
  return {
    name: target.name,
    compatibility_date: COMPATIBILITY_DATE,
    assets: {
      directory: target.outDirectory,
      not_found_handling: "404-page",
      html_handling: "auto-trailing-slash",
    },
    workers_dev: true,
    preview_urls: true,
    ...(target.customDomain === null ? {} : { routes: [{ pattern: target.customDomain, custom_domain: true }] }),
  };
}

export function writeWorkerConfig(file: string, target: WorkerTarget): void {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(workerConfig(target), null, 2)}\n`);
}

/** 正式发布的输出里「Deployed <名字> triggers」下面列出的临时网址。 */
export function deployedUrlFrom(output: string): string | undefined {
  const after = output.slice(Math.max(0, output.indexOf("Deployed ")));
  return /https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev/.exec(after)?.[0];
}

/** 上传预览版本的输出里的两个网址：这一版专属的，和固定别名的。 */
export function previewUrlsFrom(output: string): { version?: string; alias?: string } {
  const version = /Version Preview URL: (https:\/\/\S+)/.exec(output)?.[1];
  const alias = /Version Preview Alias URL: (https:\/\/\S+)/.exec(output)?.[1];
  return { ...(version === undefined ? {} : { version }), ...(alias === undefined ? {} : { alias }) };
}

export interface WorkerUpload {
  /** 这一次上传能马上打开的网址，抽查用。 */
  readonly checkUrl: string;
  /** 之后一直能用的网址：正式发布是临时网址 <名字>.<账号子域>.workers.dev，预览是 preview 别名。 */
  readonly stableUrl: string;
}

/** 正式发布：新版本马上替换线上版本。 */
export async function deployWorker(configFile: string, cwd: string): Promise<WorkerUpload> {
  const result = await runWrangler(["deploy", "--config", configFile], cwd);
  if (result.status !== 0) throw new Error("发布到 Cloudflare Workers 失败，原因见上面 wrangler 的输出");
  const url = deployedUrlFrom(result.output);
  if (url === undefined) throw new Error("发布完成了，但 wrangler 的输出里找不到临时网址");
  return { checkUrl: url, stableUrl: url };
}

/** 预览：只上传一个版本，拿到预览网址，线上版本不动。Worker 要先正式发布过一次。 */
export async function uploadPreviewVersion(configFile: string, cwd: string, alias: string): Promise<WorkerUpload> {
  const result = await runWrangler(["versions", "upload", "--config", configFile, "--preview-alias", alias], cwd);
  if (result.status !== 0) throw new Error("上传预览版本失败，原因见上面 wrangler 的输出（第一次要先正式发布一次）");
  const urls = previewUrlsFrom(result.output);
  if (urls.version === undefined) throw new Error("上传完成了，但 wrangler 的输出里找不到预览网址");
  return { checkUrl: urls.version, stableUrl: urls.alias ?? urls.version };
}
