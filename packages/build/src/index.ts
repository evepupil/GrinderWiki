import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { publicationIssues, type CategoryDefinition, type StoredProduct } from "@wiki-forge/catalog";
import { writeWebImage } from "./images.js";
import { toSiteProduct, type SiteProduct } from "./site-data.js";

// 导出网站数据：只导出通过上网站检查的产品，写数据文件和网页图片。

export interface ExportTarget {
  /** 网站读取的数据文件，例如 apps/site/src/data/grinders.json。 */
  readonly dataFile: string;
  /** 网页图片目录，例如 apps/site/public/products。 */
  readonly imageDirectory: string;
  /** 图片在网站上的路径前缀，例如 /products。 */
  readonly imagePublicPath: string;
}

export interface ExportResult {
  readonly exported: number;
  readonly skipped: readonly { readonly slug: string; readonly reasons: readonly string[] }[];
}

function byBrandAndModel(a: StoredProduct, b: StoredProduct): number {
  return a.brand.localeCompare(b.brand) || a.model.localeCompare(b.model);
}

export async function exportSiteData(
  products: readonly StoredProduct[],
  category: CategoryDefinition,
  target: ExportTarget,
): Promise<ExportResult> {
  const definitions = new Map(category.parameters.map((definition) => [definition.key, definition]));
  const skipped: { slug: string; reasons: string[] }[] = [];
  const output: SiteProduct[] = [];
  mkdirSync(target.imageDirectory, { recursive: true });

  for (const product of [...products].sort(byBrandAndModel)) {
    const reasons = publicationIssues(product, category);
    if (reasons.length > 0) {
      skipped.push({ slug: product.slug, reasons });
      continue;
    }
    const first = product.images[0];
    const image =
      first === undefined
        ? null
        : await writeWebImage(first, target.imageDirectory, `${product.slug}.webp`, target.imagePublicPath);
    output.push(toSiteProduct(product, definitions, image));
  }

  mkdirSync(dirname(target.dataFile), { recursive: true });
  writeFileSync(target.dataFile, `${JSON.stringify({ products: output }, null, 2)}\n`);
  return { exported: output.length, skipped };
}

export { cleanQuote, groupSources, toSiteProduct, toSiteSpec } from "./site-data.js";
export type { SiteProduct, SiteSource, SiteSpec } from "./site-data.js";
