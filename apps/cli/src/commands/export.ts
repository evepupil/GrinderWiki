import { exportSiteData, writeSiteBundle, type ExportResult } from "@wiki-forge/build";
import { openCatalog } from "@wiki-forge/storage";
import type { SiteContext } from "../site-config.js";
import { readSitePack } from "../site-pack.js";
import { collectDebtRows, debtLines } from "../translate/debt.js";
import { runCommand, type CommandRunner } from "../translate/runner.js";

// 从主库导出网站数据文件和网页图片，再把站点包（配置、展示方式、各语言文字、站标）交给网站；
// 之后重新构建网站即可。站点包先读，写错了不动网站现有的数据。

export async function runExport(site: SiteContext): Promise<ExportResult> {
  const pack = readSitePack(site);
  const store = openCatalog(site.databasePath, site.siteId);
  try {
    const result = await exportSiteData(store.readProducts(), store.readBrands(), site.category, {
      dataFile: site.siteDataFile,
      imageDirectory: site.siteImageDirectory,
      imagePublicPath: "/products",
      defaultLocale: site.site.defaultLocale,
      brandImageDirectory: site.siteBrandImageDirectory,
      brandImagePublicPath: "/brand-marks",
    });
    writeSiteBundle(pack, { bundleFile: site.siteBundleFile, iconFile: site.siteIconFile, icon: pack.favicon });
    return result;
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
