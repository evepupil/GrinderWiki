import type { BrandMark, BrandRecord, Product } from "./types";

// 品牌（功能 11.1、11.2）：由产品资料归并出来，再补上品牌资料里的官网、国家和标志图；
// 没有品牌资料时，官网取产品官方页面所在的网站。

export interface BrandInfo {
  name: string;
  slug: string;
  /** 品牌官网首页，例如 https://www.baratza.com。 */
  site: string;
  /** 显示用的站点名，例如 baratza.com。 */
  host: string;
  /** 品牌所在国家的两位代码；还没收到时为空。 */
  country: string | null;
  logo: BrandMark | null;
  icon: BrandMark | null;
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

export function brandsOf(products: readonly Product[], records: readonly BrandRecord[] = []): BrandInfo[] {
  const recordOf = new Map(records.map((record) => [record.name, record]));
  const byName = new Map<string, Product[]>();
  for (const product of products) byName.set(product.brand, [...(byName.get(product.brand) ?? []), product]);
  return [...byName.entries()]
    .map(([name, list]) => {
      const record = recordOf.get(name);
      const url = new URL(record?.website ?? list[0]!.officialUrl);
      return {
        name,
        slug: brandSlug(name),
        site: record?.website ?? url.origin,
        host: url.hostname.replace(/^www\./, ""),
        country: record?.country ?? null,
        logo: record?.logo ?? null,
        icon: record?.icon ?? null,
        products: list,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** 品牌首字母圆标：数字开头的品牌（例如 1Zpresso）取前两个字符。 */
export function brandInitials(name: string): string {
  return /^\d/.test(name) ? name.slice(0, 2) : name.slice(0, 1).toUpperCase();
}
