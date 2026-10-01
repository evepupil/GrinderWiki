import { absoluteUrl } from "@/lib/i18n/paths";
import type { I18n } from "@/lib/i18n/translator";

// 结构化数据（功能 12.5）的公共部分：带正式域名的完整网址、整个网站和站点主体的标识、面包屑。
// 各页面的结构化数据用这里的写法，网址都是完整网址，站点主体只在首页写一次，其他页面用 @id 引用。

/** 这种语言下某个路径的完整网址，例如 i18n.path("/brands/") → https://example.com/de/brands/。 */
export function ldUrl(i18n: I18n, localizedPath: string): string {
  return absoluteUrl(i18n.site.config, localizedPath);
}

/** 整个网站（WebSite）的标识，各语言共用一个。 */
export function websiteId(i18n: I18n): string {
  return `${absoluteUrl(i18n.site.config, "/")}#website`;
}

/** 整站数据集（Dataset）的标识：关于页写数据集本身，数据页的网页引用它。 */
export function datasetId(i18n: I18n): string {
  return `${absoluteUrl(i18n.site.config, "/")}#dataset`;
}

/** 做这个站的主体（Organization）的标识。 */
export function organizationId(i18n: I18n): string {
  return `${absoluteUrl(i18n.site.config, "/")}#organization`;
}

/** 首页上的网站和站点主体：站名、正式网址、语言、站标、联系邮箱。 */
export function websiteGraph(i18n: I18n): object[] {
  const config = i18n.site.config;
  return [
    {
      "@type": "WebSite",
      "@id": websiteId(i18n),
      name: config.name,
      url: ldUrl(i18n, i18n.path("/")),
      inLanguage: i18n.locale.tag,
      publisher: { "@id": organizationId(i18n) },
    },
    {
      "@type": "Organization",
      "@id": organizationId(i18n),
      name: config.name,
      url: absoluteUrl(config, "/"),
      logo: absoluteUrl(config, "/icon.svg"),
      ...(config.contactEmail === null ? {} : { email: config.contactEmail }),
    },
  ];
}

/** 面包屑：最后一项是当前页，不写网址。 */
export function breadcrumbList(i18n: I18n, items: readonly { name: string; path?: string }[]): object {
  return {
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      ...(item.path === undefined ? {} : { item: ldUrl(i18n, item.path) }),
    })),
  };
}

/** 一串带网址的条目（品牌、榜单、排行里的产品）。 */
export function itemList(
  i18n: I18n,
  name: string,
  items: readonly { name: string; path: string }[],
  order?: "ascending",
): object {
  return {
    "@type": "ItemList",
    name,
    ...(order === "ascending" ? { itemListOrder: "https://schema.org/ItemListOrderAscending" } : {}),
    numberOfItems: items.length,
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      url: ldUrl(i18n, item.path),
    })),
  };
}
