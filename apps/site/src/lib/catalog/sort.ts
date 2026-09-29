import { numericSpan } from "./specs";
import type { Product } from "./types";

// 排序（功能 7.11）：默认新款在前；也能按名字、按任意数值参数的两个方向排。
// 缺值的一律排在最后，不当成 0。

export type SortDirection = "asc" | "desc";

export interface SortChoice {
  dir: SortDirection;
  /** 排序面板按钮上的短词，例如 Lightest。 */
  short: string;
  /** 工具条上的完整说法，例如 Lightest、Biggest hopper。 */
  label: string;
}

export interface SortField {
  /** 网址里的短名，例如 weight-asc 里的 weight。 */
  id: string;
  /** 参数键。 */
  key: string;
  /** 两个方向，常用的在前。 */
  choices: readonly [SortChoice, SortChoice];
}

const choice = (dir: SortDirection, short: string, label = short): SortChoice => ({ dir, short, label });

/** 能排序的数值参数，按排序面板里的先后排。 */
export const SORT_FIELDS = [
  {
    id: "burr",
    key: "burr_diameter",
    choices: [choice("desc", "Largest", "Largest burrs"), choice("asc", "Smallest", "Smallest burrs")],
  },
  { id: "weight", key: "weight", choices: [choice("asc", "Lightest"), choice("desc", "Heaviest")] },
  {
    id: "capacity",
    key: "capacity",
    choices: [choice("desc", "Biggest", "Biggest hopper"), choice("asc", "Smallest", "Smallest hopper")],
  },
  {
    id: "speed",
    key: "grind_speed",
    choices: [choice("desc", "Fastest", "Fastest grinding"), choice("asc", "Slowest", "Slowest grinding")],
  },
  { id: "height", key: "height", choices: [choice("asc", "Shortest"), choice("desc", "Tallest")] },
  { id: "width", key: "width", choices: [choice("asc", "Narrowest"), choice("desc", "Widest")] },
  { id: "depth", key: "length", choices: [choice("asc", "Shallowest"), choice("desc", "Deepest")] },
  {
    id: "power",
    key: "power",
    choices: [choice("desc", "Most", "Most power"), choice("asc", "Least", "Least power")],
  },
  {
    id: "rpm",
    key: "rpm",
    choices: [choice("desc", "Fastest", "Fastest burrs"), choice("asc", "Slowest", "Slowest burrs")],
  },
] as const satisfies readonly SortField[];

type FieldId = (typeof SORT_FIELDS)[number]["id"];

export type SortId = "newest" | "name" | `${FieldId}-${SortDirection}`;

function fieldById(id: string): SortField | undefined {
  return SORT_FIELDS.find((field) => field.id === id);
}

/** 某个参数能不能排序；能的话返回它的排序字段（表格表头用）。 */
export function sortFieldFor(key: string): SortField | undefined {
  return SORT_FIELDS.find((field) => field.key === key);
}

export function sortIdOf(field: SortField, dir: SortDirection): SortId {
  return `${field.id}-${dir}` as SortId;
}

/** 拆开排序编号；新款、名字两种返回 undefined。 */
export function sortParts(sort: SortId): { field: SortField; choice: SortChoice } | undefined {
  const match = /^([a-z]+)-(asc|desc)$/.exec(sort);
  const field = match ? fieldById(match[1] ?? "") : undefined;
  const picked = field?.choices.find((option) => option.dir === match?.[2]);
  return field && picked ? { field, choice: picked } : undefined;
}

export function parseSort(value: string | null): SortId {
  if (value === "newest" || value === "name") return value;
  if (value !== null && sortParts(value as SortId)) return value as SortId;
  return "newest";
}

/** 工具条上显示的排序说法。 */
export function sortLabel(sort: SortId): string {
  if (sort === "newest") return "Newest";
  if (sort === "name") return "Name";
  return sortParts(sort)?.choice.label ?? "Newest";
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

export function sortProducts(products: readonly Product[], sort: SortId): Product[] {
  const list = [...products];
  if (sort === "newest") return list.sort(byNumber("release_year", -1, "max"));
  if (sort === "name") return list.sort(byName);
  const parts = sortParts(sort);
  if (!parts) return list;
  // 区间值从小到大排时看小的一端，从大到小排时看大的一端。
  const ascending = parts.choice.dir === "asc";
  return list.sort(byNumber(parts.field.key, ascending ? 1 : -1, ascending ? "min" : "max"));
}
