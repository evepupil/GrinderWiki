import type { I18n } from "@/lib/i18n/translator";
import { matchesCondition, type ParamDef, type SiteModel } from "@/lib/site/model";
import type { Product } from "./types";
import { valueState } from "./value-status";

// 参数的叫法和分组。参数定义来自站点包（品类定义 + display.json 的分组），叫法在语言文件的 params 里。

export function paramName(i18n: I18n, key: string): string {
  return i18n.t(["params", key, "name"]);
}

export function paramDescription(i18n: I18n, key: string): string {
  return i18n.t(["params", key, "description"]);
}

/** 对比表里更优值旁的小标签，例如 Largest。 */
export function paramBestLabel(i18n: I18n, key: string): string | undefined {
  return i18n.maybe(["params", key, "best"]);
}

export interface SpecGroupView {
  id: string;
  label: string;
  params: ParamDef[];
}

/**
 * 按分组列出参数。分组写了 hideWhen 时，这几款全都满足条件就整组不显示，
 * 例如手摇磨豆机不显示电气一组；对比页里只要有一款电动的就显示。
 */
export function specGroups(i18n: I18n, products: readonly Product[]): SpecGroupView[] {
  const site = i18n.site;
  return site.display.specGroups
    .filter(
      (group) =>
        group.hideWhen === undefined ||
        products.length === 0 ||
        !products.every((product) => matchesCondition(site, product, group.hideWhen!)),
    )
    .map((group) => ({
      id: group.id,
      label: i18n.t(["groups", group.id]),
      params: group.parameters.flatMap((key) => site.paramByKey.get(key) ?? []),
    }));
}

/** 一款产品的参数表：这款用不上的参数整行去掉，一个分组里一行不剩时整组也不显示（功能 6.5）。 */
export function specGroupsFor(i18n: I18n, product: Product): SpecGroupView[] {
  return specGroups(i18n, [product])
    .map((group) => ({
      ...group,
      params: group.params.filter((def) => valueState(i18n.site, product, def.key) !== "notApplicable"),
    }))
    .filter((group) => group.params.length > 0);
}

/** 参数表里参数的先后，来源编号按它排。 */
export function displayOrder(site: SiteModel): string[] {
  return site.params.map((def) => def.key);
}
