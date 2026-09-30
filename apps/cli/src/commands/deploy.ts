import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { setGlobalProxyFromEnv } from "node:http";
import path from "node:path";
import {
  changedUrls,
  checkRelease,
  hashPages,
  indexNowKey,
  indexNowKeyPath,
  internalPath,
  listOutputFiles,
  PAGES_FREE_LIMITS,
  readOutputPages,
  readOutputText,
  sitemapLocations,
  smokeTest,
  submitIndexNow,
  urlPathOf,
  type IndexNowResult,
  type OutputPage,
  type ReleaseProblem,
  type SmokeCheck,
} from "@wiki-forge/build";
import { publishedLocales } from "@wiki-forge/catalog";
import { deployToPages, ensurePagesProject } from "../cloudflare-pages.js";
import { readNotifiedPages, writeNotifiedPages } from "../release-state.js";
import type { SiteContext } from "../site-config.js";
import { runExport } from "./export.js";

// 发布一个站（功能 15.7）：从主库导出 → 只带已上线的语言构建 → 发布前体检 → 上传 → 打开几页抽查；
// 发到正式版本、正式域名也接上了时，再抽查正式域名，并把变了的网页通知搜索引擎（IndexNow）。
// 体检有错误就停下，不上传；上传失败、抽查不通过、通知失败都如实报出来。

export interface DeployOptions {
  /** true：发到 preview 分支（https://preview.<项目>.pages.dev），不动正式版本，也不通知搜索引擎。 */
  readonly preview: boolean;
  /** true：只导出、构建、体检，不上传。 */
  readonly dryRun: boolean;
}

export interface DeployResult {
  /** 只体检不上传时为 null。 */
  readonly deploymentUrl: string | null;
  readonly branchUrl: string | null;
  /** 这次上传的专属网址上的抽查。 */
  readonly smoke: readonly SmokeCheck[];
  /** 正式域名上的抽查；没发正式版本或域名还没接上时为空。 */
  readonly originSmoke: readonly SmokeCheck[];
  /** 通知搜索引擎的结果；没通知时为 null（附原因）。 */
  readonly indexNow: IndexNowResult | null;
  readonly notes: readonly string[];
  readonly warnings: readonly ReleaseProblem[];
}

/** 构建产物里必须有的：首页、404 页、Pages 的响应头规则、给搜索引擎和 AI 的说明。 */
const REQUIRED_FILES = ["index.html", "404.html", "_headers", "robots.txt", "llms.txt", "llms-full.txt"];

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

/** 站点地图里的每个网址配上它的网页内容，算摘要用。 */
function sitemapPages(sitemap: string | undefined, pages: readonly OutputPage[], origin: string) {
  const byPath = new Map(pages.map((page) => [urlPathOf(page.path), page.html]));
  return sitemapLocations(sitemap ?? "").flatMap((url) => {
    const pathname = internalPath(url, origin);
    const html = pathname === undefined ? undefined : byPath.get(pathname);
    return html === undefined ? [] : [{ url, html }];
  });
}

/** 正式域名接上了没有：能打开首页、不是托管的出错页。 */
async function originIsLive(origin: string): Promise<boolean> {
  try {
    const response = await fetch(`${origin}/`, { redirect: "manual" });
    return response.status === 200;
  } catch {
    return false;
  }
}

export async function runDeploy(site: SiteContext, options: DeployOptions, log: Log): Promise<DeployResult> {
  const origin = requireSetting(site.site.origin, "site.json 还没写正式域名 origin，发布前要先定下来");
  // 本机经代理上网时，抽查线上页面、通知搜索引擎也走同一个代理。
  setGlobalProxyFromEnv();
  const notes: string[] = [];

  const exported = await runExport(site);
  log(`导出 ${String(exported.exported)} 款到网站数据，跳过 ${String(exported.skipped.length)} 款`);
  log(
    `这次上线的语言：${publishedLocales(site.site)
      .map((locale) => locale.label)
      .join("、")}`,
  );
  buildRelease(site, log);
  // IndexNow 的钥匙文件：证明网站是我们的，放在根目录。
  writeFileSync(path.join(site.siteOutDirectory, indexNowKeyPath(origin).slice(1)), indexNowKey(origin));

  const files = listOutputFiles(site.siteOutDirectory);
  const pages = readOutputPages(site.siteOutDirectory, files);
  const sitemap = readOutputText(site.siteOutDirectory, "sitemap.xml");
  const problems = checkRelease(
    files,
    pages,
    { origin, limits: PAGES_FREE_LIMITS, requiredFiles: REQUIRED_FILES },
    sitemap,
  );
  const errors = problems.filter((problem) => problem.severity === "error");
  const warnings = problems.filter((problem) => problem.severity === "warning");
  log(
    `体检：${String(files.length)} 个文件、${String(pages.length)} 个网页，错误 ${String(errors.length)} 处，提醒 ${String(warnings.length)} 处`,
  );
  if (warnings.length > 0) log(summarizeWarnings(warnings).join("\n"));
  if (errors.length > 0) throw new Error(`体检没通过，没有上传：\n${describeProblems(errors)}`);
  if (options.dryRun) {
    notes.push("只体检，没有上传");
    return { deploymentUrl: null, branchUrl: null, smoke: [], originSmoke: [], indexNow: null, notes, warnings };
  }

  const project = requireSetting(site.site.pagesProject, "site.json 还没写 pagesProject（Cloudflare Pages 项目名）");
  const branch = options.preview ? "preview" : "main";
  if ((await ensurePagesProject(project, site.projectRoot)) === "created") {
    log(`新建了 Cloudflare Pages 项目 ${project}`);
  }
  log(`上传到 Cloudflare Pages：项目 ${project}，分支 ${branch}`);
  const deployment = await deployToPages(site.siteOutDirectory, project, branch, site.projectRoot);

  const productPage = files.find((file) => /^specs\/[^/]+\/index\.html$/.test(file.path));
  const smokePages = ["/", ...(productPage ? [urlPathOf(productPage.path)] : [])];
  const smokeFiles = ["/robots.txt", "/sitemap.xml", "/llms.txt", "/share/site.png", indexNowKeyPath(origin)];
  const fetcher = (url: string) => fetch(url, { redirect: "manual" });
  log(`抽查 ${deployment.deploymentUrl} …`);
  const smoke = await smokeTest(
    { baseUrl: deployment.deploymentUrl, pages: smokePages, files: smokeFiles, expectNoindex: true },
    fetcher,
  );

  let originSmoke: SmokeCheck[] = [];
  let indexNow: IndexNowResult | null = null;
  if (options.preview) {
    notes.push("预览分支：不动正式版本，不通知搜索引擎");
  } else if (!(await originIsLive(origin))) {
    notes.push(`正式域名 ${origin} 还没接上：跳过正式域名的抽查和通知搜索引擎`);
  } else {
    log(`抽查正式域名 ${origin} …`);
    originSmoke = await smokeTest(
      { baseUrl: origin, pages: smokePages, files: smokeFiles, expectNoindex: false, attempts: 6 },
      fetcher,
    );
    if (originSmoke.every((check) => check.ok)) {
      const current = hashPages(sitemapPages(sitemap, pages, origin));
      const urls = changedUrls(readNotifiedPages(site), current);
      log(`通知搜索引擎（IndexNow）：${String(urls.length)} 个网址有变化`);
      indexNow = await submitIndexNow(origin, urls, (url, body) =>
        fetch(url, { method: "POST", headers: { "content-type": "application/json; charset=utf-8" }, body }),
      );
      if (indexNow.ok) writeNotifiedPages(site, current);
    } else {
      notes.push("正式域名的抽查没通过：先不通知搜索引擎");
    }
  }
  return { ...deployment, smoke, originSmoke, indexNow, notes, warnings };
}
