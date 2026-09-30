import path from "node:path";
import { openCatalog } from "@wiki-forge/storage";
import { errorMessage, type SiteContext } from "../site-config.js";
import { checkFile, formatCheckedFile } from "./check.js";

// 检查后写进主库。每个文件单独处理：一个文件不合格不影响别的文件；
// 一款产品在一个事务里整份保存，同一款再交就整体更新。型号清单只用来派活，不入库。

export interface IngestLine {
  readonly file: string;
  readonly status: "saved" | "skipped" | "failed";
  readonly message: string;
}

export async function runIngest(site: SiteContext, files: readonly string[]): Promise<IngestLine[]> {
  const lines: IngestLine[] = [];
  const store = openCatalog(site.databasePath, site.siteId);
  try {
    for (const file of files) {
      const checked = await checkFile(site, file);
      if (checked.parsed === null || checked.problems.length > 0) {
        lines.push({ file, status: "failed", message: formatCheckedFile(checked, site.projectRoot) });
        continue;
      }
      try {
        switch (checked.parsed.kind) {
          case "product":
            await store.saveProduct(checked.parsed.product, site.category, path.dirname(file));
            lines.push({ file, status: "saved", message: formatCheckedFile(checked, site.projectRoot) });
            break;
          case "brands":
            await store.saveBrands(checked.parsed.list.brands, path.dirname(file));
            lines.push({ file, status: "saved", message: formatCheckedFile(checked, site.projectRoot) });
            break;
          case "logos":
            await store.saveBrandLogos(checked.parsed.list.logos, path.dirname(file));
            lines.push({ file, status: "saved", message: formatCheckedFile(checked, site.projectRoot) });
            break;
          case "models":
            lines.push({
              file,
              status: "skipped",
              message: `跳过    ${path.relative(site.projectRoot, file)}（型号清单不入库）`,
            });
            break;
        }
      } catch (error) {
        lines.push({
          file,
          status: "failed",
          message: `写入失败 ${path.relative(site.projectRoot, file)}：${errorMessage(error)}`,
        });
      }
    }
  } finally {
    store.close();
  }
  return lines;
}
