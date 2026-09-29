import { exportSiteData, type ExportResult } from "@wiki-forge/build";
import { openCatalog } from "@wiki-forge/storage";
import type { SiteContext } from "../site-config.js";

// 从主库导出网站数据文件和网页图片，替换网站当前用的数据；之后重新构建网站即可。

export async function runExport(site: SiteContext): Promise<ExportResult> {
  const store = openCatalog(site.databasePath, site.siteId);
  try {
    return await exportSiteData(store.readProducts(), store.readBrands(), site.category, {
      dataFile: site.siteDataFile,
      imageDirectory: site.siteImageDirectory,
      imagePublicPath: "/products",
      brandImageDirectory: site.siteBrandImageDirectory,
      brandImagePublicPath: "/brand-marks",
    });
  } finally {
    store.close();
  }
}
