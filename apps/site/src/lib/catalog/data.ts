import raw from "@/data/grinders.json";
import { brandsOf, type BrandInfo } from "./brands";
import { countriesWithPages } from "./countries";
import { catalogSchema, type BrandRecord, type Product } from "./types";

// 读取主库导出的网站数据，并按数据规则检查一遍；格式不对时构建直接失败。
// 只在构建时（服务端组件）调用，数据文件不会整份打进浏览器脚本。

const catalog = catalogSchema.parse(raw);
const brandCountry = new Map(catalog.brands.map((brand) => [brand.name, brand.country]));

/** 全部产品，每款顺带品牌所在国家（按国家筛选、显示用）。 */
export function loadProducts(): Product[] {
  return catalog.products.map((product) => ({ ...product, brandCountry: brandCountry.get(product.brand) ?? null }));
}

/** 品牌资料：官网、国家、标志图。只有产品上了网站的品牌才会导出。 */
export function loadBrandRecords(): BrandRecord[] {
  return catalog.brands;
}

/** 有产品的品牌，带上品牌资料里的官网、国家和标志图。 */
export function loadBrands(): BrandInfo[] {
  return brandsOf(loadProducts(), catalog.brands);
}

/** 够数单独出国家页的国家代码。 */
export function loadCountryPageCodes(): Set<string> {
  return new Set(countriesWithPages(loadBrands()).map((country) => country.code));
}
