import type { BrandInfo } from "@/lib/catalog/brands";
import { countriesWithPages } from "@/lib/catalog/countries";
import { glossaryTerms } from "@/lib/catalog/glossary";
import { buildRankings } from "@/lib/catalog/rankings";
import { productCheckedAt } from "@/lib/catalog/sources";
import type { Product } from "@/lib/catalog/types";
import type { I18n } from "@/lib/i18n/translator";
import { PRIVACY_UPDATED } from "@/lib/site/privacy";

// 全站要给搜索引擎的页面：路径（不带语言前缀）和这一页内容最近核对的日期。站点地图、IndexNow 用它。
// 页面清单和各页面的 generateStaticParams 同一套算法（产品、品牌、国家、排行、术语）；两边对不上时，
// 发布前体检会查出站点地图里有打不开的网址、或者有网页没进站点地图。对比页只在浏览器里按网址出内容，不收录。
// 联系页只在站点填了联系邮箱时才有内容，没填就不列（页面本身显示 404）。

export type PageKind =
  | "home"
  | "product"
  | "brands"
  | "brand"
  | "country"
  | "rankings"
  | "ranking"
  | "glossary"
  | "term"
  | "about"
  | "data"
  | "contact"
  | "privacy";

export interface SitePage {
  /** 默认语言的网址路径，例如 /specs/baratza-encore/。 */
  readonly path: string;
  readonly kind: PageKind;
  /** 这一页的数据最近一次核对的日期（YYYY-MM-DD）；一款数据都没有时为空。 */
  readonly lastModified: string | null;
}

export function latestCheckedAt(products: readonly Pick<Product, "sources">[]): string | null {
  let latest: string | null = null;
  for (const product of products) {
    const date = productCheckedAt(product);
    if (date !== null && (latest === null || date > latest)) latest = date;
  }
  return latest;
}

/** i18n 用默认语言：术语页、国家页的网址片段按默认语言取，各语言共用。 */
export function sitePages(i18n: I18n, products: readonly Product[], brands: readonly BrandInfo[]): SitePage[] {
  const available = products.filter((product) => product.availability === "available");
  const everything = latestCheckedAt(products);
  const page = (path: string, kind: PageKind, lastModified = everything): SitePage => ({ path, kind, lastModified });
  return [
    page("/", "home"),
    ...products.map((product) => page(`/specs/${product.slug}/`, "product", productCheckedAt(product))),
    page("/brands/", "brands"),
    ...brands.map((brand) => page(`/brands/${brand.slug}/`, "brand", latestCheckedAt(brand.products))),
    ...countriesWithPages(i18n, brands).map((country) =>
      page(`/countries/${country.slug}/`, "country", latestCheckedAt(country.products)),
    ),
    page("/rankings/", "rankings"),
    ...buildRankings(i18n.site, available).map((ranking) =>
      page(`/rankings/${ranking.slug}/`, "ranking", latestCheckedAt(ranking.entries.map((entry) => entry.product))),
    ),
    page("/glossary/", "glossary"),
    ...glossaryTerms(i18n).map((term) => page(`/glossary/${term.slug}/`, "term")),
    page("/about/", "about"),
    page("/data/", "data"),
    ...(i18n.site.config.contactEmail === null ? [] : [page("/contact/", "contact", null)]),
    page("/privacy/", "privacy", PRIVACY_UPDATED),
  ];
}
