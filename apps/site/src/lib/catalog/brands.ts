import type { Product } from "./types";

// 品牌（功能 11.1、11.2）：由产品资料归并出来，官网取产品官方页面所在的网站。

export interface BrandInfo {
  name: string;
  slug: string;
  /** 品牌官网首页，例如 https://www.baratza.com。 */
  site: string;
  /** 显示用的站点名，例如 baratza.com。 */
  host: string;
  products: Product[];
}

/** 品牌网址片段：小写，去掉重音，其余符号换成连字符。 */
export function brandSlug(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export function brandHref(name: string): string {
  return `/brands/${brandSlug(name)}/`;
}

export function brandsOf(products: readonly Product[]): BrandInfo[] {
  const byName = new Map<string, Product[]>();
  for (const product of products) byName.set(product.brand, [...(byName.get(product.brand) ?? []), product]);
  return [...byName.entries()]
    .map(([name, list]) => {
      const url = new URL(list[0]!.officialUrl);
      return {
        name,
        slug: brandSlug(name),
        site: url.origin,
        host: url.hostname.replace(/^www\./, ""),
        products: list,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** 品牌首字母圆标：数字开头的品牌（例如 1Zpresso）取前两个字符。 */
export function brandInitials(name: string): string {
  return /^\d/.test(name) ? name.slice(0, 2) : name.slice(0, 1).toUpperCase();
}
