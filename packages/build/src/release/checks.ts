import { htmlLang, jsonLdBlocks, linkHref, metaContent, pageTitle, referencedUrls } from "./html.js";
import type { OutputFile, OutputPage } from "./output-files.js";

// 发布前体检：构建产物能不能发到线上。错误（error）拦住发布；提醒（warning）只列出来，不拦。
// 查四类：托管的限额和不该带上的本机文件；每个网页给搜索引擎和社交平台的基本信息；站内链接和分享预览图
// 都指向真实存在的文件；站点地图和网页对得上（地图里的网址都打得开，该收录的网页都在地图里）。

export type Severity = "error" | "warning";

export interface ReleaseProblem {
  readonly severity: Severity;
  /** 出问题的文件（相对产物目录）；整批的问题为空字符串。 */
  readonly path: string;
  readonly message: string;
}

export interface HostingLimits {
  readonly maxFiles: number;
  readonly maxFileBytes: number;
}

/** Cloudflare Workers 放静态文件的免费版上限：一个版本最多 20,000 个文件，单个文件最大 25 MiB。 */
export const FREE_PLAN_LIMITS: HostingLimits = { maxFiles: 20_000, maxFileBytes: 25 * 1024 * 1024 };

export interface ReleaseCheckOptions {
  /** 正式域名，例如 https://example.com；定了之后正式网址、分享预览图必须是带域名的完整网址，还要有站点地图。 */
  readonly origin: string | null;
  readonly limits: HostingLimits;
  /** 必须有的文件，例如 index.html、404.html、_headers、robots.txt。 */
  readonly requiredFiles: readonly string[];
}

/** 本机才有的东西：主库和写入日志、环境变量文件、收件箱、备份、日志。 */
const PRIVATE_FILES = [
  /\.(sqlite3?|db)(-wal|-shm|-journal)?$/i,
  /(^|\/)\.env(\.|$)/i,
  /(^|\/)(inbox|backups?)\//i,
  /\.log$/i,
];

const TITLE_WARN_LENGTH = 70;
const DESCRIPTION_WARN_LENGTH = 170;

/** 404 页面各有几份（404.html、404/、_not-found/），不当普通页面查。 */
export function isNotFoundPage(filePath: string): boolean {
  return filePath === "404.html" || filePath.startsWith("404/") || filePath.startsWith("_not-found");
}

/** 网页文件在网站上的网址路径：specs/x/index.html → /specs/x/，index.html → /。 */
export function urlPathOf(filePath: string): string {
  if (filePath === "index.html") return "/";
  if (filePath.endsWith("/index.html")) return `/${filePath.slice(0, -"index.html".length)}`;
  return `/${filePath}`;
}

function safeDecode(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

/** 站内地址对应的文件在不在：/x/ 找 x/index.html，/x 找 x、x/index.html 或 x.html（托管会自动补斜杠）。 */
export function resolvesToFile(urlPath: string, files: ReadonlySet<string>): boolean {
  const clean = safeDecode(urlPath).replace(/^\/+/, "");
  if (clean === "") return files.has("index.html");
  if (clean.endsWith("/")) return files.has(`${clean}index.html`);
  return files.has(clean) || files.has(`${clean}/index.html`) || files.has(`${clean}.html`);
}

/** 站内地址去掉查询和锚点后的路径；站外地址、邮件链接、托管自带的地址返回 undefined。 */
export function internalPath(url: string, origin: string | null): string | undefined {
  let target = url;
  if (origin !== null && (target === origin || target.startsWith(`${origin}/`))) {
    target = target.slice(origin.length) || "/";
  }
  if (!target.startsWith("/") || target.startsWith("//")) return undefined;
  const path = target.replace(/[?#].*$/, "");
  if (path.startsWith("/cdn-cgi/")) return undefined;
  return path === "" ? "/" : path;
}

export function checkOutputFiles(files: readonly OutputFile[], options: ReleaseCheckOptions): ReleaseProblem[] {
  const problems: ReleaseProblem[] = [];
  const { maxFiles, maxFileBytes } = options.limits;
  if (files.length > maxFiles) {
    problems.push({
      severity: "error",
      path: "",
      message: `一共 ${String(files.length)} 个文件，超过托管一次最多 ${String(maxFiles)} 个的上限`,
    });
  }
  const present = new Set(files.map((file) => file.path));
  for (const required of options.requiredFiles) {
    if (!present.has(required)) problems.push({ severity: "error", path: required, message: "缺少这个文件" });
  }
  for (const file of files) {
    if (file.bytes > maxFileBytes) {
      const mib = (file.bytes / 1024 / 1024).toFixed(1);
      problems.push({ severity: "error", path: file.path, message: `${mib} MiB，超过单个文件的上限` });
    }
    if (PRIVATE_FILES.some((pattern) => pattern.test(file.path))) {
      problems.push({ severity: "error", path: file.path, message: "本机私有的文件，不能发到线上" });
    }
  }
  return problems;
}

function checkPageTags(page: OutputPage, origin: string | null): ReleaseProblem[] {
  const problems: ReleaseProblem[] = [];
  const error = (message: string) => problems.push({ severity: "error", path: page.path, message });
  const warning = (message: string) => problems.push({ severity: "warning", path: page.path, message });
  const html = page.html;

  if (htmlLang(html) === undefined) error("<html> 没有写语言");
  const title = pageTitle(html);
  if (title === undefined || title === "") error("没有标题");
  else if (title.length > TITLE_WARN_LENGTH) warning(`标题 ${String(title.length)} 个字符，搜索结果里会被截断`);
  const description = metaContent(html, "description");
  if (description === undefined || description === "") error("没有摘要");
  else if (description.length > DESCRIPTION_WARN_LENGTH) {
    warning(`摘要 ${String(description.length)} 个字符，搜索结果里会被截断`);
  }

  const canonical = linkHref(html, "canonical");
  const expected = urlPathOf(page.path);
  if (canonical === undefined) error("没有正式网址（canonical）");
  else if (origin !== null && canonical !== `${origin}${expected}`) {
    error(`正式网址是 ${canonical}，应该是 ${origin}${expected}`);
  } else if (origin === null && canonical !== expected) {
    error(`正式网址是 ${canonical}，应该是 ${expected}`);
  }

  if (origin !== null) {
    const image = metaContent(html, "og:image");
    if (image === undefined) error("没有分享预览图（og:image）");
    else if (!image.startsWith(`${origin}/`)) error(`分享预览图 ${image} 不是本站带域名的完整网址`);
  }

  for (const block of jsonLdBlocks(html)) {
    try {
      const data = JSON.parse(block) as Record<string, unknown>;
      if (data["@context"] !== "https://schema.org") error("结构化数据没有写 @context");
    } catch {
      error("结构化数据不是合法的 JSON");
    }
  }
  return problems;
}

/** 同一种语言里两个页面标题一样，搜索结果里分不清。 */
function duplicateTitles(pages: readonly OutputPage[]): ReleaseProblem[] {
  const byTitle = new Map<string, string[]>();
  for (const page of pages) {
    const title = pageTitle(page.html);
    if (title === undefined || title === "") continue;
    const key = `${htmlLang(page.html) ?? ""}\u0000${title}`;
    byTitle.set(key, [...(byTitle.get(key) ?? []), page.path]);
  }
  return [...byTitle.entries()]
    .filter(([, paths]) => paths.length > 1)
    .map(([key, paths]) => ({
      severity: "error" as const,
      path: paths[0] ?? "",
      message: `和 ${paths.slice(1).join("、")} 用了同一个标题「${key.split("\u0000")[1] ?? ""}」`,
    }));
}

/** 网页头里写了不收录（noindex）的页面，例如对比页。 */
export function isNoindexPage(html: string): boolean {
  return (metaContent(html, "robots") ?? "").toLowerCase().includes("noindex");
}

/** 分享预览图（og:image）也算站内地址，和链接一起查。 */
function pageUrls(html: string): string[] {
  const image = metaContent(html, "og:image");
  return image === undefined ? referencedUrls(html) : [...referencedUrls(html), image];
}

/** 站内链接指向的文件都要在；同一个坏链接在很多页面出现时只报一次，写上出现的页数。 */
function brokenLinks(
  pages: readonly OutputPage[],
  files: ReadonlySet<string>,
  origin: string | null,
): ReleaseProblem[] {
  const broken = new Map<string, { first: string; count: number }>();
  for (const page of pages) {
    const seen = new Set<string>();
    for (const url of pageUrls(page.html)) {
      const path = internalPath(url, origin);
      if (path === undefined || seen.has(path) || resolvesToFile(path, files)) continue;
      seen.add(path);
      const entry = broken.get(path);
      if (entry) entry.count += 1;
      else broken.set(path, { first: page.path, count: 1 });
    }
  }
  return [...broken.entries()].map(([path, { first, count }]) => ({
    severity: "error" as const,
    path: first,
    message: `链接指向不存在的地址 ${path}${count > 1 ? `（一共 ${String(count)} 个页面有这个链接）` : ""}`,
  }));
}

export function checkOutputPages(
  pages: readonly OutputPage[],
  files: readonly OutputFile[],
  options: ReleaseCheckOptions,
): ReleaseProblem[] {
  const fileSet = new Set(files.map((file) => file.path));
  const regular = pages.filter((page) => !isNotFoundPage(page.path));
  return [
    ...regular.flatMap((page) => checkPageTags(page, options.origin)),
    ...duplicateTitles(regular),
    ...brokenLinks(pages, fileSet, options.origin),
  ];
}

/** 站点地图里的网址。 */
export function sitemapLocations(xml: string): string[] {
  return [...xml.matchAll(/<loc>([^<]*)<\/loc>/g)].map((match) => (match[1] ?? "").replace(/&amp;/g, "&"));
}

/**
 * 站点地图和网页对得上：定了正式域名就必须有站点地图；地图里的网址都是本站网址、都打得开；
 * 该收录的网页（404 和写了不收录的除外）都在地图里。
 */
export function checkSitemap(
  sitemap: string | undefined,
  pages: readonly OutputPage[],
  files: readonly OutputFile[],
  origin: string | null,
): ReleaseProblem[] {
  if (origin === null) return [];
  if (sitemap === undefined) return [{ severity: "error", path: "sitemap.xml", message: "缺少站点地图" }];
  const problems: ReleaseProblem[] = [];
  const fileSet = new Set(files.map((file) => file.path));
  const listed = new Set<string>();
  for (const location of sitemapLocations(sitemap)) {
    const path = internalPath(location, origin);
    if (path === undefined || !location.startsWith(`${origin}/`)) {
      problems.push({ severity: "error", path: "sitemap.xml", message: `${location} 不是本站的网址` });
    } else if (!resolvesToFile(path, fileSet)) {
      problems.push({ severity: "error", path: "sitemap.xml", message: `${location} 打不开：没有对应的网页` });
    } else {
      listed.add(path);
    }
  }
  const missing = pages.filter(
    (page) => !isNotFoundPage(page.path) && !isNoindexPage(page.html) && !listed.has(urlPathOf(page.path)),
  );
  for (const page of missing) {
    problems.push({ severity: "error", path: page.path, message: "这一页不在站点地图里" });
  }
  return problems;
}

export function checkRelease(
  files: readonly OutputFile[],
  pages: readonly OutputPage[],
  options: ReleaseCheckOptions,
  sitemap: string | undefined,
): ReleaseProblem[] {
  return [
    ...checkOutputFiles(files, options),
    ...checkOutputPages(pages, files, options),
    ...checkSitemap(sitemap, pages, files, options.origin),
  ];
}
