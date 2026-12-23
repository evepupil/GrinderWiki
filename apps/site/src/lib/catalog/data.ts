import { readDataJson } from "@/lib/site/load";
import { brandsOf, type BrandInfo } from "./brands";
import { countryCodesWithPages } from "./countries";
import { catalogSchema, type BrandRecord, type Product } from "./types";

// 读取主库导出的产品数据（src/data/catalog.json），并按数据规则检查一遍；格式不对时构建直接失败。
// 只在构建时（服务端组件）调用，数据文件不会整份打进浏览器脚本。

let catalog: ReturnType<typeof catalogSchema.parse> | undefined;

function loadCatalog() {
  catalog ??= catalogSchema.parse(readDataJson("catalog.json"));
  return catalog;
}

/** 全部产品，每款顺带品牌所在国家（按国家筛选、显示用）。 */
export function loadProducts(): Product[] {
  const { products, brands } = loadCatalog();
  const brandCountry = new Map(brands.map((brand) => [brand.name, brand.country]));
  return products.map((product) => ({ ...product, brandCountry: brandCountry.get(product.brand) ?? null }));
}

/**
 * 列表页（首页、品牌页、国家页）交给浏览器的产品：去掉来源、原文摘录和产品页才用的组图（卡片只用主图）。
 * 列表、筛选、卡片用不到它们，它们却占了网页里产品数据的很大一块，手机上解析这些数据拖慢页面能点的时间；
 * 产品页、对比页、排行照常用 loadProducts。
 */
export function loadListingProducts(): Product[] {
  return loadProducts().map((product) => ({ ...product, sources: [], citations: {}, gallery: [], relations: null }));
}

/** 品牌资料：官网、国家、标志图。只有产品上了网站的品牌才会导出。 */
export function loadBrandRecords(): BrandRecord[] {
  return loadCatalog().brands;
}

/** 有产品的品牌，带上品牌资料里的官网、国家和标志图。 */
export function loadBrands(): BrandInfo[] {
  return brandsOf(loadProducts(), loadCatalog().brands);
}

/** 够数单独出国家页的国家代码。 */
export function loadCountryPageCodes(): Set<string> {
  return countryCodesWithPages(loadBrands());
}
