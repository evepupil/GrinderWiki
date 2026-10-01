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
  FREE_PLAN_LIMITS,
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
import { deployWorker, uploadPreviewVersion, writeWorkerConfig, type WorkerUpload } from "../cloudflare-workers.js";
import { domainOnCloudflare } from "../domain.js";
import { readNotifiedPages, writeNotifiedPages } from "../release-state.js";
import type { SiteContext } from "../site-config.js";
import { collectDebtRows, liveDebtLines, untranslatedBlock } from "../translate/debt.js";
import { runCommand, type CommandRunner } from "../translate/runner.js";
import { runExport, sourceAgeReport } from "./export.js";

// 发布一个站（功能 15.7）：从主库导出 → 已上线的语言译文欠账清零才往下走 → 只带已上线的语言构建 → 发布前体检 → 上传 → 打开几页抽查；
// 发到正式版本、正式域名也接上了时，再抽查正式域名，并把变了的网页通知搜索引擎（IndexNow）。
// 体检有错误就停下，不上传；上传失败、抽查不通过、通知失败都如实报出来。

export interface DeployOptions {
  /** true：只上传一个预览版本（https://preview-<名字>.<账号子域>.workers.dev），不动线上版本，也不通知搜索引擎。 */
  readonly preview: boolean;
  /** true：只导出、构建、体检，不上传。 */
  readonly dryRun: boolean;
  /** true：已上线的语言还有译文欠账也照发（欠账的地方网站显示默认语言）；默认拦住。 */
  readonly allowUntranslated: boolean;
}

export interface DeployResult {
  /** 这次上传能马上打开、拿来抽查的网址；只体检不上传时为 null。 */
  readonly deploymentUrl: string | null;
  /** 之后一直能用的临时网址（正式发布）或预览别名（预览）；只体检不上传时为 null。 */
  readonly stableUrl: string | null;
  /** 这次上传的网址上的抽查。 */
  readonly smoke: readonly SmokeCheck[];
  /** 正式域名上的抽查；没发正式版本或域名还没接上时为空。 */
  readonly originSmoke: readonly SmokeCheck[];
  /** 通知搜索引擎的结果；没通知时为 null（附原因）。 */
  readonly indexNow: IndexNowResult | null;
  readonly notes: readonly string[];
  readonly warnings: readonly ReleaseProblem[];
}

/** 构建产物里必须有的：首页、404 页、响应头规则、给搜索引擎和 AI 的说明。 */
const REQUIRED_FILES = ["index.html", "404.html", "_headers", "robots.txt", "llms.txt", "llms-full.txt"];

type Log = (line: string) => void;

function requireSetting<T>(value: T | null | undefined, message: string): T {
  if (value === null || value === undefined) throw new Error(message);
  return value;
}

/**
 * 译文关：已经标了上线的语言还有欠账（没翻、过期、数据原话没译、体检没法确认）就停下，不构建不上传。
 * 带 --allow-untranslated 才放行，并把欠账列出来。体检跑不出结果也停下：不能因为没查出来就当没有欠账。
 */
export function checkTranslations(
  site: SiteContext,
  options: DeployOptions,
  log: Log,
  run: CommandRunner = runCommand,
): void {
  // 没有外语上线（目前的磨豆机站就是这样）时没有可拦的，不白等体检。
  if (!publishedLocales(site.site).some((locale) => locale.code !== site.site.defaultLocale)) return;
  const rows = collectDebtRows(site, run);
  const block = untranslatedBlock(site.siteId, rows);
  if (block === null) return;
  if (!options.allowUntranslated) throw new Error(block);
  log(["带着译文欠账发布（--allow-untranslated），欠账的地方网站会显示默认语言：", ...liveDebtLines(rows)].join("\n"));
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
  // 标价这类会变的参数，来源太旧就提醒一句（只提醒，不拦发布）。
  for (const line of sourceAgeReport(site, exported.sourceAges)) log(line);
  checkTranslations(site, options, log);
  buildRelease(site, log);
  // IndexNow 的钥匙文件：证明网站是我们的，放在根目录。
  writeFileSync(path.join(site.siteOutDirectory, indexNowKeyPath(origin).slice(1)), indexNowKey(origin));

  const files = listOutputFiles(site.siteOutDirectory);
  const pages = readOutputPages(site.siteOutDirectory, files);
  const sitemap = readOutputText(site.siteOutDirectory, "sitemap.xml");
  const problems = checkRelease(
    files,
    pages,
    { origin, limits: FREE_PLAN_LIMITS, requiredFiles: REQUIRED_FILES },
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
    return { deploymentUrl: null, stableUrl: null, smoke: [], originSmoke: [], indexNow: null, notes, warnings };
  }

  const workerName = requireSetting(site.site.workerName, "site.json 还没写 workerName（Cloudflare Worker 的名字）");
  // 正式域名已经接入 Cloudflare（在 Cloudflare 买的域名就是）时一起绑上；还没接入就只发到临时网址。
  const customDomain = (await domainOnCloudflare(origin)) ? new URL(origin).hostname : null;
  if (customDomain === null) notes.push(`正式域名 ${origin} 还没接入 Cloudflare：只发到临时网址`);
  const configFile = path.join(site.projectRoot, "artifacts", "deploy", site.siteId, "wrangler.json");
  writeWorkerConfig(configFile, { name: workerName, outDirectory: site.siteOutDirectory, customDomain });
  let deployment: WorkerUpload;
  if (options.preview) {
    log(`上传预览版本到 Cloudflare Workers：${workerName}`);
    deployment = await uploadPreviewVersion(configFile, site.projectRoot, "preview");
  } else {
    log(`发布到 Cloudflare Workers：${workerName}${customDomain === null ? "" : `，绑定 ${customDomain}`}`);
    deployment = await deployWorker(configFile, site.projectRoot);
  }

  const productPage = files.find((file) => /^specs\/[^/]+\/index\.html$/.test(file.path));
  const smokePages = ["/", ...(productPage ? [urlPathOf(productPage.path)] : [])];
  const smokeFiles = ["/robots.txt", "/sitemap.xml", "/llms.txt", "/share/site.png", indexNowKeyPath(origin)];
  const fetcher = (url: string) => fetch(url, { redirect: "manual" });
  log(`抽查 ${deployment.checkUrl} …`);
  const smoke = await smokeTest(
    { baseUrl: deployment.checkUrl, pages: smokePages, files: smokeFiles, expectNoindex: true },
    fetcher,
  );

  let originSmoke: SmokeCheck[] = [];
  let indexNow: IndexNowResult | null = null;
  if (options.preview) {
    notes.push("预览版本：线上版本没动，不通知搜索引擎");
  } else if (customDomain === null || !(await originIsLive(origin))) {
    notes.push(`正式域名 ${origin} 还打不开：跳过正式域名的抽查和通知搜索引擎`);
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
  return {
    deploymentUrl: deployment.checkUrl,
    stableUrl: deployment.stableUrl,
    smoke,
    originSmoke,
    indexNow,
    notes,
    warnings,
  };
}
