import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseCategory, parseSite, type CategoryDefinition, type SiteConfig } from "@wiki-forge/catalog";

// 一个站在本机的全部位置：站点包（配置、品类定义、展示配置、各语言文字、站标）、主库、备份、收件箱，
// 以及导出给网站的数据放在哪。

/** 站点标识会拿来当目录名，不能带路径分隔符。 */
const SITE_ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}$/;

export interface SiteContext {
  readonly projectRoot: string;
  readonly siteId: string;
  readonly siteDirectory: string;
  readonly site: SiteConfig;
  readonly category: CategoryDefinition;
  readonly databasePath: string;
  readonly backupsDirectory: string;
  /** 苦工交资料的地方：sites/<站点>/inbox。 */
  readonly inboxDirectory: string;
  /** 网站怎么展示（display.json）、各语言文字（locales/）、站标（brand/）。 */
  readonly displayFile: string;
  readonly localesDirectory: string;
  readonly brandDirectory: string;
  /** 导出时不放上网站的产品图（images.json，可以没有）。 */
  readonly imageHideFile: string;
  /** 网站读取的产品数据、站点包和网页图片目录。 */
  readonly siteDataFile: string;
  readonly siteBundleFile: string;
  readonly siteIconFile: string;
  readonly siteImageDirectory: string;
  /** 网站上的品牌标志图目录。 */
  readonly siteBrandImageDirectory: string;
  /** 网站程序目录和它的构建产物（纯静态网站，发布时整个目录上传）。 */
  readonly siteAppDirectory: string;
  readonly siteOutDirectory: string;
}

/** 从本文件的位置往上找仓库根目录，命令不依赖当前所在目录。 */
export function findProjectRoot(): string {
  let directory = path.dirname(fileURLToPath(import.meta.url));
  for (;;) {
    if (existsSync(path.join(directory, "pnpm-workspace.yaml"))) return directory;
    const parent = path.dirname(directory);
    if (parent === directory) throw new Error("Could not locate the wiki-forge project root");
    directory = parent;
  }
}

export function parseSiteId(raw: string | undefined): string {
  if (raw === undefined || raw.length === 0) throw new Error("缺少 --site，例如 --site example");
  if (!SITE_ID_PATTERN.test(raw)) throw new Error(`站点标识「${raw}」只能用小写字母、数字和连字符`);
  return raw;
}

export function readJsonFile(filePath: string): unknown {
  let text: string;
  try {
    text = readFileSync(filePath, "utf8");
  } catch (error) {
    if (errorHasCode(error, "ENOENT")) throw new Error(`文件不存在：${filePath}`, { cause: error });
    throw error;
  }
  try {
    return JSON.parse(text.replace(/^\uFEFF/, "")) as unknown;
  } catch (error) {
    throw new Error(`不是合法的 JSON：${filePath}（${errorMessage(error)}）`, { cause: error });
  }
}

export function loadSiteContext(siteId: string, projectRoot = findProjectRoot()): SiteContext {
  const siteDirectory = path.join(projectRoot, "sites", siteId);
  const site = parseSite(readJsonFile(path.join(siteDirectory, "site.json")));
  const category = parseCategory(readJsonFile(path.join(siteDirectory, "category.json")));
  if (site.id !== siteId) throw new Error(`site.json 里的 id「${site.id}」和 --site「${siteId}」不一致`);
  return {
    projectRoot,
    siteId,
    siteDirectory,
    site,
    category,
    databasePath: path.join(siteDirectory, "catalog.sqlite"),
    backupsDirectory: path.join(projectRoot, "backups", siteId),
    inboxDirectory: path.join(siteDirectory, "inbox"),
    displayFile: path.join(siteDirectory, "display.json"),
    localesDirectory: path.join(siteDirectory, "locales"),
    brandDirectory: path.join(siteDirectory, "brand"),
    imageHideFile: path.join(siteDirectory, "images.json"),
    siteDataFile: path.join(projectRoot, "apps", "site", "src", "data", "catalog.json"),
    siteBundleFile: path.join(projectRoot, "apps", "site", "src", "data", "site.json"),
    siteIconFile: path.join(projectRoot, "apps", "site", "public", "icon.svg"),
    siteImageDirectory: path.join(projectRoot, "apps", "site", "public", "products"),
    siteBrandImageDirectory: path.join(projectRoot, "apps", "site", "public", "brand-marks"),
    siteAppDirectory: path.join(projectRoot, "apps", "site"),
    siteOutDirectory: path.join(projectRoot, "apps", "site", "out"),
  };
}

export function errorHasCode(error: unknown, code: string): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === code;
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
