import type { I18n } from "@/lib/i18n/translator";
import { matchesCondition, type SiteModel } from "@/lib/site/model";
import type { Product } from "./types";

// 首页图标条里的场景和常用分类（功能 1.1、7.8），来自站点包的 display.json；「全部」由模板自带。
// 每一类都只按已入库的参数判断，不靠人工挑选。

export const ALL_CATEGORY = "all";

export interface Category {
  id: string;
  /** 图标名，见 components/site/site-icon.tsx。 */
  icon: string;
  matches: (product: Product) => boolean;
}

/** 一类少于 3 款时不显示，避免数据还没补齐时出现几乎空的分类。 */
export const MIN_CATEGORY_SIZE = 3;

const cache = new WeakMap<SiteModel, readonly Category[]>();

export function categoriesOf(site: SiteModel): readonly Category[] {
  const cached = cache.get(site);
  if (cached) return cached;
  const list: Category[] = [
    { id: ALL_CATEGORY, icon: "layout-grid", matches: () => true },
    ...site.display.scenes.map((scene) => ({
      id: scene.id,
      icon: scene.icon,
      matches: (product: Product) => matchesCondition(site, product, scene.when),
    })),
  ];
  cache.set(site, list);
  return list;
}

export function categoryById(site: SiteModel, id: string | null | undefined): Category {
  const list = categoriesOf(site);
  return list.find((c) => c.id === id) ?? list[0]!;
}

/**
 * 只保留有足够产品、又真能缩小范围的分类；「全部」始终保留。
 * 品牌页里一个品牌全是电动的，「电动」和「全部」是同一批产品，就不显示。
 */
export function visibleCategories(site: SiteModel, products: readonly Product[]): Category[] {
  return categoriesOf(site).filter((c) => {
    if (c.id === ALL_CATEGORY) return true;
    const count = products.filter(c.matches).length;
    return count >= MIN_CATEGORY_SIZE && count < products.length;
  });
}

/** 图标条上的短名，例如 Electric。 */
export function categoryLabel(i18n: I18n, id: string): string {
  return i18n.t(["scenes", id, "label"]);
}

/** 这一类的标题，例如 Electric grinders，首页分组和术语页入口用。 */
export function categoryTitle(i18n: I18n, id: string): string {
  return i18n.t(["scenes", id, "title"]);
}

/** 结果标题里的款数，例如 12 electric grinders。 */
export function categoryResults(i18n: I18n, id: string, count: number): string {
  return i18n.t(["scenes", id, "results"], { count });
}
