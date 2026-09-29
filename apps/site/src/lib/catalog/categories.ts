import { booleanValue, enumValue, listValue, numericSpan } from "./specs";
import type { Product } from "./types";

// 首页图标条里的场景和常用分类（功能 1.1、7.8）。
// 每一类都只按已入库的参数判断，不靠人工挑选。

export const CATEGORY_IDS = [
  "all",
  "electric",
  "manual",
  "flat",
  "conical",
  "large-burrs",
  "stepless",
  "portable",
  "scale",
  "espresso",
  "pour-over",
] as const;

export type CategoryId = (typeof CATEGORY_IDS)[number];

export interface Category {
  id: CategoryId;
  label: string;
  /** 结果页标题里用的复数名称，例如「electric grinders」。 */
  plural: string;
  matches: (product: Product) => boolean;
}

/** 大磨盘的起点：60 mm 及以上。 */
export const LARGE_BURR_MM = 60;
/** 便携手摇：手摇且不超过 800 克，沿用旧版品类配置里的场景定义。 */
export const PORTABLE_MAX_GRAMS = 800;
/** 一类少于 3 款时不显示，避免数据还没补齐时出现几乎空的分类。 */
export const MIN_CATEGORY_SIZE = 3;

export const CATEGORIES: readonly Category[] = [
  { id: "all", label: "All", plural: "grinders", matches: () => true },
  {
    id: "electric",
    label: "Electric",
    plural: "electric grinders",
    matches: (p) => enumValue(p, "grinder_type") === "electric",
  },
  {
    id: "manual",
    label: "Hand grinders",
    plural: "hand grinders",
    matches: (p) => enumValue(p, "grinder_type") === "manual",
  },
  {
    id: "flat",
    label: "Flat burrs",
    plural: "flat burr grinders",
    matches: (p) => enumValue(p, "burr_shape") === "flat",
  },
  {
    id: "conical",
    label: "Conical burrs",
    plural: "conical burr grinders",
    matches: (p) => enumValue(p, "burr_shape") === "conical",
  },
  {
    id: "large-burrs",
    label: "Large burrs",
    plural: "grinders with 60 mm+ burrs",
    matches: (p) => (numericSpan(p, "burr_diameter")?.max ?? 0) >= LARGE_BURR_MM,
  },
  {
    id: "stepless",
    label: "Stepless",
    plural: "stepless grinders",
    matches: (p) => enumValue(p, "adjustment") === "stepless",
  },
  {
    id: "portable",
    label: "Portable",
    plural: "portable hand grinders",
    matches: (p) =>
      enumValue(p, "grinder_type") === "manual" && (numericSpan(p, "weight")?.max ?? Infinity) <= PORTABLE_MAX_GRAMS,
  },
  {
    id: "scale",
    label: "Built-in scale",
    plural: "grinders with a built-in scale",
    matches: (p) => booleanValue(p, "scale_dosing") === true,
  },
  {
    id: "espresso",
    label: "Espresso",
    plural: "espresso grinders",
    matches: (p) => listValue(p, "brew_methods").includes("espresso"),
  },
  {
    id: "pour-over",
    label: "Pour-over",
    plural: "pour-over grinders",
    matches: (p) => listValue(p, "brew_methods").includes("filter"),
  },
];

export function categoryById(id: string | null | undefined): Category {
  return CATEGORIES.find((c) => c.id === id) ?? CATEGORIES[0]!;
}

/**
 * 只保留有足够产品、又真能缩小范围的分类；「All」始终保留。
 * 品牌页里一个品牌全是电动的，「Electric」和「All」是同一批产品，就不显示。
 */
export function visibleCategories(products: readonly Product[]): Category[] {
  return CATEGORIES.filter((c) => {
    if (c.id === "all") return true;
    const count = products.filter(c.matches).length;
    return count >= MIN_CATEGORY_SIZE && count < products.length;
  });
}
