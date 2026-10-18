import type { SiteModel } from "@/lib/site/model";
import { categoryById, MIN_CATEGORY_SIZE } from "./categories";
import { productName } from "./specs";
import type { Product } from "./types";

// 首页最底下的全部产品清单（照 Airbnb 首页底部的链接清单）：按首页分组的那几类分标签，标签里按名称排；
// 哪一类都不属于的产品放进最后一个兜底标签。这样每款产品在首页都有链接，搜索引擎从首页一步就能到全部产品页。

/** 兜底标签：首页那几类都不包含的产品。 */
export const OTHER_TAB = "other";

export interface DirectoryTab {
  /** 首页分组用的分类 id；兜底标签是 OTHER_TAB。 */
  readonly id: string;
  readonly products: readonly Product[];
}

export function directoryTabs(site: SiteModel, products: readonly Product[], localeTag: string): DirectoryTab[] {
  const collator = new Intl.Collator(localeTag, { sensitivity: "base", numeric: true });
  const byName = (list: readonly Product[]) =>
    [...list].sort((a, b) => collator.compare(productName(a), productName(b)));
  const covered = new Set<string>();
  const tabs: DirectoryTab[] = [];
  for (const section of site.display.home.sections) {
    if (tabs.some((tab) => tab.id === section.scene)) continue;
    const matched = products.filter(categoryById(site, section.scene).matches);
    if (matched.length < MIN_CATEGORY_SIZE) continue;
    for (const product of matched) covered.add(product.slug);
    tabs.push({ id: section.scene, products: byName(matched) });
  }
  const rest = products.filter((product) => !covered.has(product.slug));
  if (rest.length > 0) tabs.push({ id: OTHER_TAB, products: byName(rest) });
  return tabs;
}
