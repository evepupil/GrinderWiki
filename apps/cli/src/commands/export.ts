import { existsSync } from "node:fs";
import { exportSiteData, hideImages, writeSiteBundle, type ExportResult, type ImageHideList } from "@wiki-forge/build";
import { openCatalog } from "@wiki-forge/storage";
import { readJsonFile, type SiteContext } from "../site-config.js";
import { readSitePack } from "../site-pack.js";
import { collectDebtRows, debtLines } from "../translate/debt.js";
import { runCommand, type CommandRunner } from "../translate/runner.js";

// 从主库导出网站数据文件和网页图片，再把站点包（配置、展示方式、各语言文字、站标）交给网站；
// 之后重新构建网站即可。站点包先读，写错了不动网站现有的数据。
// 站点包里有 images.json 时，里面写的产品图导出时跳过（主库里的图不动）。

export interface CliExportResult extends ExportResult {
  /** images.json 藏起了几张图。 */
  readonly hiddenImages: number;
  /** images.json 里对不上的条目，只提醒。 */
  readonly imageProblems: readonly string[];
}

/** 读 images.json：型号标识 → 要藏的图的校验值前缀；文件可以不存在。 */
export function readImageHideList(site: SiteContext): ImageHideList {
  if (!existsSync(site.imageHideFile)) return {};
  const data = readJsonFile(site.imageHideFile);
  const hide = typeof data === "object" && data !== null ? (data as { hide?: unknown }).hide : undefined;
  if (typeof hide !== "object" || hide === null || Array.isArray(hide)) {
    throw new Error(`${site.imageHideFile} 要写成 { "hide": { "<型号标识>": ["<图的校验值前缀>"] } }`);
  }
  const list: Record<string, string[]> = {};
  for (const [slug, prefixes] of Object.entries(hide)) {
    if (!Array.isArray(prefixes) || prefixes.some((prefix) => typeof prefix !== "string")) {
      throw new Error(`${site.imageHideFile}：${slug} 的值要写成字符串数组`);
    }
    list[slug] = prefixes as string[];
  }
  return list;
}

export async function runExport(site: SiteContext): Promise<CliExportResult> {
  const pack = readSitePack(site);
  const hide = readImageHideList(site);
  const store = openCatalog(site.databasePath, site.siteId);
  try {
    const curated = hideImages(store.readProducts(), hide);
    const result = await exportSiteData(curated.products, store.readBrands(), site.category, {
      dataFile: site.siteDataFile,
      imageDirectory: site.siteImageDirectory,
      imagePublicPath: "/products",
      defaultLocale: site.site.defaultLocale,
      brandImageDirectory: site.siteBrandImageDirectory,
      brandImagePublicPath: "/brand-marks",
    });
    writeSiteBundle(pack, { bundleFile: site.siteBundleFile, iconFile: site.siteIconFile, icon: pack.favicon });
    return { ...result, hiddenImages: curated.hidden, imageProblems: curated.problems };
  } finally {
    store.close();
  }
}

/**
 * 导出后给数据那边看的译文欠账：新收的数据给各语言添了多少活。
 * 体检没跑出来也只是提醒一句，不影响导出。
 */
export function translationDebtLines(site: SiteContext, run: CommandRunner = runCommand): string[] {
  try {
    return debtLines(collectDebtRows(site, run));
  } catch (error) {
    const reason = error instanceof Error ? (error.message.split(/\r?\n/)[0] ?? "") : String(error);
    return [`译文欠账：没查出来（${reason}）`];
  }
}
