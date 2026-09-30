import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import path from "node:path";

// 调 wrangler（Cloudflare 的命令行工具）把构建产物发到 Cloudflare Pages。
// 登录用本机 wrangler 已有的登录（wrangler login），或环境变量 CLOUDFLARE_API_TOKEN；凭证不写进任何文件。

const require = createRequire(import.meta.url);

function wranglerEntry(): string {
  return path.join(path.dirname(require.resolve("wrangler/package.json")), "bin", "wrangler.js");
}

interface CommandResult {
  readonly status: number;
  readonly output: string;
}

/** 运行 wrangler，输出照常打到终端，同时收下来给后面读网址。 */
function runWrangler(args: readonly string[], cwd: string, echo: boolean): Promise<CommandResult> {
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
      if (echo) stream.write(text);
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

/** 项目不存在就建一个，生产分支叫 main；已经有了什么也不做。 */
export async function ensurePagesProject(project: string, cwd: string): Promise<"created" | "exists"> {
  const result = await runWrangler(["pages", "project", "create", project, "--production-branch", "main"], cwd, false);
  if (result.status === 0) return "created";
  if (/already exists|8000002/i.test(result.output)) return "exists";
  throw new Error(`建 Cloudflare Pages 项目「${project}」失败：\n${result.output.trim()}`);
}

export interface PagesDeployment {
  /** 这一次上传专属的网址，例如 https://1a2b3c4d.grinder-wiki.pages.dev。 */
  readonly deploymentUrl: string;
  /** 分支的固定网址：生产分支是 https://<项目>.pages.dev，其他分支是 https://<分支>.<项目>.pages.dev。 */
  readonly branchUrl: string;
}

/** 从 wrangler 的输出里找这次上传的网址：「Take a peek over at https://<编号>.<项目子域>.pages.dev」。 */
export function deploymentUrlFrom(output: string): string | undefined {
  return /Take a peek over at (https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.pages\.dev)/.exec(output)?.[1];
}

/**
 * 分支的固定网址。项目子域一般就是项目名，被别人占了时 Cloudflare 会在后面加几个字符（例如 stary-2ir），
 * 所以从这次上传的网址里取，不直接用项目名拼。
 */
export function branchUrlOf(deploymentUrl: string, branch: string): string {
  const subdomain = new URL(deploymentUrl).hostname.split(".").slice(1).join(".");
  return branch === "main" ? `https://${subdomain}` : `https://${branch}.${subdomain}`;
}

export async function deployToPages(
  outDirectory: string,
  project: string,
  branch: string,
  cwd: string,
): Promise<PagesDeployment> {
  const result = await runWrangler(
    ["pages", "deploy", outDirectory, "--project-name", project, "--branch", branch, "--commit-dirty=true"],
    cwd,
    true,
  );
  if (result.status !== 0) throw new Error("上传到 Cloudflare Pages 失败，原因见上面 wrangler 的输出");
  const deploymentUrl = deploymentUrlFrom(result.output);
  if (deploymentUrl === undefined) throw new Error("上传完成了，但 wrangler 的输出里找不到这次的网址");
  return { deploymentUrl, branchUrl: branchUrlOf(deploymentUrl, branch) };
}
