import type { I18n } from "@/lib/i18n/translator";
import type { SiteModel } from "@/lib/site/model";
import { numericSpan } from "./specs";
import type { Product } from "./types";

// 排序（功能 7.11）：默认新款在前；也能按名字、按站点包里列出的数值参数的两个方向排。
// 缺值的一律排在最后，不当成 0。网址里写成 newest、name、weight-asc 这样。

export type SortDirection = "asc" | "desc";
export type SortId = string;

export const DEFAULT_SORT: SortId = "newest";

export interface SortField {
  /** 网址里的短名，例如 weight-asc 里的 weight。 */
  id: string;
  /** 参数键。 */
  key: string;
  /** 两个方向，常用的在前。 */
  directions: readonly [SortDirection, SortDirection];
}

const cache = new WeakMap<SiteModel, readonly SortField[]>();

/** 能排序的数值参数，按排序面板里的先后排。 */
export function sortFields(site: SiteModel): readonly SortField[] {
  const cached = cache.get(site);
  if (cached) return cached;
  const fields = site.display.sort.fields.map((field) => ({
    id: field.id,
    key: field.param,
    directions: (field.first === "asc" ? ["asc", "desc"] : ["desc", "asc"]) as readonly [SortDirection, SortDirection],
  }));
  cache.set(site, fields);
  return fields;
}

/** 某个参数能不能排序；能的话返回它的排序字段（表格表头用）。 */
export function sortFieldFor(site: SiteModel, key: string): SortField | undefined {
  return sortFields(site).find((field) => field.key === key);
}

export function sortIdOf(field: SortField, dir: SortDirection): SortId {
  return `${field.id}-${dir}`;
}

/** 拆开排序编号；新款、名字两种返回 undefined。 */
export function sortParts(site: SiteModel, sort: SortId): { field: SortField; dir: SortDirection } | undefined {
  const match = /^([a-z0-9]+(?:-[a-z0-9]+)*)-(asc|desc)$/.exec(sort);
  if (match === null) return undefined;
  const field = sortFields(site).find((candidate) => candidate.id === match[1]);
  return field ? { field, dir: match[2] as SortDirection } : undefined;
}

export function parseSort(site: SiteModel, value: string | null): SortId {
  if (value === "newest" || value === "name") return value;
  if (value !== null && sortParts(site, value)) return value;
  return DEFAULT_SORT;
}

/** 排序面板按钮上的短词，例如 Lightest。 */
export function sortShortLabel(i18n: I18n, field: SortField, dir: SortDirection): string {
  return (
    i18n.maybe(["sort", field.id, dir, "short"]) ?? i18n.t(dir === "asc" ? "sortMenu.ascending" : "sortMenu.descending")
  );
}

/** 工具条上的完整说法，例如 Biggest hopper；没写时和短词一样。 */
export function sortChoiceLabel(i18n: I18n, field: SortField, dir: SortDirection): string {
  return i18n.maybe(["sort", field.id, dir, "label"]) ?? sortShortLabel(i18n, field, dir);
}

/** 工具条上显示的排序说法。 */
export function sortLabel(i18n: I18n, sort: SortId): string {
  if (sort === "name") return i18n.t("sortMenu.name");
  const parts = sortParts(i18n.site, sort);
  return parts ? sortChoiceLabel(i18n, parts.field, parts.dir) : i18n.t("sortMenu.newest");
}

function byName(a: Product, b: Product): number {
  return a.brand.localeCompare(b.brand) || a.model.localeCompare(b.model);
}

function byNumber(key: string, direction: 1 | -1, pick: "min" | "max") {
  return (a: Product, b: Product): number => {
    const va = numericSpan(a, key)?.[pick];
    const vb = numericSpan(b, key)?.[pick];
    if (va === undefined && vb === undefined) return byName(a, b);
    if (va === undefined) return 1;
    if (vb === undefined) return -1;
    return (va - vb) * direction || byName(a, b);
  };
}

export function sortProducts(site: SiteModel, products: readonly Product[], sort: SortId): Product[] {
  const list = [...products];
  if (sort === "name") return list.sort(byName);
  const parts = sortParts(site, sort);
  if (!parts) {
    // 新款在前：按站点指定的年份参数，没有年份的排最后；站点没指定时按名字。
    const newest = site.display.sort.newest;
    return list.sort(newest === undefined ? byName : byNumber(newest, -1, "max"));
  }
  // 区间值从小到大排时看小的一端，从大到小排时看大的一端。
  const ascending = parts.dir === "asc";
  return list.sort(byNumber(parts.field.key, ascending ? 1 : -1, ascending ? "min" : "max"));
}
