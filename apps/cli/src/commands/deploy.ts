import { spawnSync } from "node:child_process";
import { setGlobalProxyFromEnv } from "node:http";
import {
  checkRelease,
  listOutputFiles,
  PAGES_FREE_LIMITS,
  readOutputPages,
  smokeTest,
  type ReleaseProblem,
  type SmokeCheck,
} from "@wiki-forge/build";
import { publishedLocales } from "@wiki-forge/catalog";
import { deployToPages, ensurePagesProject } from "../cloudflare-pages.js";
import type { SiteContext } from "../site-config.js";
import { runExport } from "./export.js";

// 发布一个站（功能 15.7）：从主库导出 → 只带已上线的语言构建 → 发布前体检 → 上传到 Cloudflare Pages → 打开几页抽查。
// 体检有错误就停下，不上传；上传失败或抽查不通过都如实报出来。

export interface DeployOptions {
  /** true：发到 preview 分支（https://preview.<项目>.pages.dev），不动正式版本。 */
  readonly preview: boolean;
}

export interface DeployResult {
  readonly deploymentUrl: string;
  readonly branchUrl: string;
  readonly smoke: readonly SmokeCheck[];
  readonly warnings: readonly ReleaseProblem[];
}

/** 构建产物里必须有的：首页、404 页、Pages 的响应头规则。 */
const REQUIRED_FILES = ["index.html", "404.html", "_headers"];

type Log = (line: string) => void;

function requireSetting<T>(value: T | null | undefined, message: string): T {
  if (value === null || value === undefined) throw new Error(message);
  return value;
}

function buildRelease(site: SiteContext, log: Log): void {
  log("构建网站（只带已上线的语言）…");
  // Windows 上 pnpm 是 .cmd，要经过命令行解释器启动；命令是写死的，没有外部输入。
  const result = spawnSync("pnpm --filter @wiki-forge/site build", {
    cwd: site.projectRoot,
    stdio: "inherit",
    shell: true,
    env: { ...process.env, WIKI_RELEASE: "1" },
  });
  if (result.status !== 0) throw new Error("网站构建失败，原因见上面的输出");
}

function describeProblems(problems: readonly ReleaseProblem[]): string {
  return problems
    .map((problem) => `  - ${problem.path === "" ? "" : `${problem.path}：`}${problem.message}`)
    .join("\n");
}

/** 提醒按内容归类，每类只举前几个例子，免得刷屏。 */
function summarizeWarnings(warnings: readonly ReleaseProblem[]): string[] {
  const groups = new Map<string, string[]>();
  for (const warning of warnings) {
    const kind = warning.message.replace(/\d+/g, "N");
    groups.set(kind, [...(groups.get(kind) ?? []), warning.path]);
  }
  return [...groups.entries()].map(
    ([kind, paths]) => `  - ${kind}：${String(paths.length)} 处，例如 ${paths.slice(0, 3).join("、")}`,
  );
}

export async function runDeploy(site: SiteContext, options: DeployOptions, log: Log): Promise<DeployResult> {
  const origin = requireSetting(site.site.origin, "site.json 还没写正式域名 origin，发布前要先定下来");
  const project = requireSetting(site.site.pagesProject, "site.json 还没写 pagesProject（Cloudflare Pages 项目名）");
  // 本机经代理上网时，抽查线上页面也走同一个代理。
  setGlobalProxyFromEnv();

  const exported = await runExport(site);
  log(`导出 ${String(exported.exported)} 款到网站数据，跳过 ${String(exported.skipped.length)} 款`);
  const languages = publishedLocales(site.site).map((locale) => locale.label);
  log(`这次上线的语言：${languages.join("、")}`);
  buildRelease(site, log);

  const files = listOutputFiles(site.siteOutDirectory);
  const pages = readOutputPages(site.siteOutDirectory, files);
  const problems = checkRelease(files, pages, { origin, limits: PAGES_FREE_LIMITS, requiredFiles: REQUIRED_FILES });
  const errors = problems.filter((problem) => problem.severity === "error");
  const warnings = problems.filter((problem) => problem.severity === "warning");
  log(
    `体检：${String(files.length)} 个文件、${String(pages.length)} 个网页，错误 ${String(errors.length)} 处，提醒 ${String(warnings.length)} 处`,
  );
  if (warnings.length > 0) log(summarizeWarnings(warnings).join("\n"));
  if (errors.length > 0) throw new Error(`体检没通过，没有上传：\n${describeProblems(errors)}`);

  const branch = options.preview ? "preview" : "main";
  if ((await ensurePagesProject(project, site.projectRoot)) === "created")
    log(`新建了 Cloudflare Pages 项目 ${project}`);
  log(`上传到 Cloudflare Pages：项目 ${project}，分支 ${branch}`);
  const deployment = await deployToPages(site.siteOutDirectory, project, branch, site.projectRoot);

  const productPage = files.find((file) => /^specs\/[^/]+\/index\.html$/.test(file.path));
  const smokePages = ["/", ...(productPage ? [`/${productPage.path.slice(0, -"index.html".length)}`] : [])];
  log(`抽查 ${deployment.deploymentUrl} …`);
  const smoke = await smokeTest(
    { baseUrl: deployment.deploymentUrl, pages: smokePages, files: [], expectNoindex: true },
    (url) => fetch(url, { redirect: "manual" }),
  );
  return { ...deployment, smoke, warnings };
}
