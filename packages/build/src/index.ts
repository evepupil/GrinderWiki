import { mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import {
  publicationIssues,
  type CategoryDefinition,
  type StoredBrandImage,
  type StoredProduct,
} from "@wiki-forge/catalog";
import { writeBrandMark, type SiteBrandMark } from "./brand-marks.js";
import { writeWebImage } from "./images.js";
import { toSiteProduct, type SiteImage, type SiteProduct } from "./site-data.js";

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

/**
 * 产品图的文件名：第一张（主图）叫 <标识>.webp，后面的叫 <标识>.2.webp、<标识>.3.webp……
 * 型号标识里没有点号，所以后面几张不会撞上别的型号的主图。
 */
export function imageFileName(slug: string, index: number): string {
  return index === 0 ? `${slug}.webp` : `${slug}.${String(index + 1)}.webp`;
}

/** 删掉图片目录里这次导出没写的 webp：产品下架或图片变少后，旧图不留在网站里。 */
function removeStaleImages(directory: string, kept: ReadonlySet<string>): void {
  for (const file of readdirSync(directory)) {
    if (file.endsWith(".webp") && !kept.has(file)) rmSync(join(directory, file));
  }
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
  const kept = new Set<string>();
  mkdirSync(target.imageDirectory, { recursive: true });

  for (const product of [...products].sort(byBrandAndModel)) {
    const reasons = publicationIssues(product, category, target.defaultLocale);
    if (reasons.length > 0) {
      skipped.push({ slug: product.slug, reasons });
      continue;
    }
    const images: SiteImage[] = [];
    for (const [index, stored] of product.images.entries()) {
      const fileName = imageFileName(product.slug, index);
      kept.add(fileName);
      images.push(await writeWebImage(stored, target.imageDirectory, fileName, target.imagePublicPath));
    }
    output.push(toSiteProduct(product, definitions, images));
  }
  removeStaleImages(target.imageDirectory, kept);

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
export { hideImages, MIN_HIDE_PREFIX, type HideResult, type ImageHideList } from "./image-hide.js";
export type { SiteProduct, SiteRelations, SiteSource, SiteSpec } from "./site-data.js";
export { markTone, type SiteBrandMark } from "./brand-marks.js";
export { buildSiteBundle, writeSiteBundle, SITE_BUNDLE_FORMAT } from "./site-bundle.js";
export type { SiteBundleFile, SiteBundleInput, SiteBundleParameter, SiteBundleTarget } from "./site-bundle.js";
export * from "./release/index.js";
