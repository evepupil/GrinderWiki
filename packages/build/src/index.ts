import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import {
  publicationIssues,
  type CategoryDefinition,
  type StoredBrandImage,
  type StoredProduct,
} from "@wiki-forge/catalog";
import { writeBrandMark, type SiteBrandMark } from "./brand-marks.js";
import { writeWebImage } from "./images.js";
import { toSiteProduct, type SiteProduct } from "./site-data.js";

// 导出网站数据：只导出通过上网站检查的产品，写数据文件和网页图片；
// 有产品上网站的品牌一并导出官网、国家和标志图。

export interface ExportTarget {
  /** 网站读取的产品数据文件，例如 apps/site/src/data/catalog.json。 */
  readonly dataFile: string;
  /** 网页图片目录，例如 apps/site/public/products。 */
  readonly imageDirectory: string;
  /** 图片在网站上的路径前缀，例如 /products。 */
  readonly imagePublicPath: string;
  /** 网站默认语言：参数值和图片说明要用这种语言的文字，否则这款不导出。 */
  readonly defaultLocale: string;
  /** 品牌标志图目录和网站上的路径前缀，例如 apps/site/public/brand-marks 和 /brand-marks。 */
  readonly brandImageDirectory: string;
  readonly brandImagePublicPath: string;
}

/** 导出所需的品牌资料，和主库读出的品牌对得上。 */
export interface ExportBrand {
  readonly name: string;
  readonly website: string | null;
  readonly country: string | null;
  readonly logo: StoredBrandImage | null;
  readonly icon: StoredBrandImage | null;
}

export interface SiteBrand {
  readonly name: string;
  readonly website: string | null;
  readonly country: string | null;
  readonly logo: SiteBrandMark | null;
  readonly icon: SiteBrandMark | null;
}

/** 文件名用的品牌标识：小写，去掉重音，其余符号换成连字符（和网站的品牌网址同一个规则）。 */
export function brandFileSlug(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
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
  brands: readonly ExportBrand[],
  category: CategoryDefinition,
  target: ExportTarget,
): Promise<ExportResult> {
  const definitions = new Map(category.parameters.map((definition) => [definition.key, definition]));
  const skipped: { slug: string; reasons: string[] }[] = [];
  const output: SiteProduct[] = [];
  mkdirSync(target.imageDirectory, { recursive: true });

  for (const product of [...products].sort(byBrandAndModel)) {
    const reasons = publicationIssues(product, category, target.defaultLocale);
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

  mkdirSync(target.brandImageDirectory, { recursive: true });
  const listed = new Set(output.map((product) => product.brand));
  const siteBrands: SiteBrand[] = [];
  for (const brand of brands) {
    if (!listed.has(brand.name)) continue;
    const slug = brandFileSlug(brand.name);
    const mark = (image: StoredBrandImage | null, role: "logo" | "icon") =>
      image === null
        ? Promise.resolve(null)
        : writeBrandMark(image, role, target.brandImageDirectory, `${slug}-${role}.webp`, target.brandImagePublicPath);
    siteBrands.push({
      name: brand.name,
      website: brand.website,
      country: brand.country,
      logo: await mark(brand.logo, "logo"),
      icon: await mark(brand.icon, "icon"),
    });
  }

  mkdirSync(dirname(target.dataFile), { recursive: true });
  writeFileSync(target.dataFile, `${JSON.stringify({ products: output, brands: siteBrands }, null, 2)}\n`);
  return { exported: output.length, skipped };
}

export { cleanQuote, groupSources, toSiteProduct, toSiteSpec } from "./site-data.js";
export type { SiteProduct, SiteSource, SiteSpec } from "./site-data.js";
export { markTone, type SiteBrandMark } from "./brand-marks.js";
export { buildSiteBundle, writeSiteBundle, SITE_BUNDLE_FORMAT } from "./site-bundle.js";
export type { SiteBundleFile, SiteBundleInput, SiteBundleParameter, SiteBundleTarget } from "./site-bundle.js";
export * from "./release/index.js";
