import { numericSpan } from "./specs";
import type { Product } from "./types";

// 排序（功能 7.11）：默认新款在前；缺值的一律排在最后，不当成 0。

export const SORT_OPTIONS = [
  { id: "newest", label: "Newest" },
  { id: "burr-desc", label: "Largest burrs" },
  { id: "weight-asc", label: "Lightest" },
  { id: "capacity-desc", label: "Biggest hopper" },
  { id: "name", label: "Name" },
] as const;

export type SortId = (typeof SORT_OPTIONS)[number]["id"];

export function parseSort(value: string | null): SortId {
  return SORT_OPTIONS.find((option) => option.id === value)?.id ?? "newest";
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
  switch (sort) {
    case "newest":
      return list.sort(byNumber("release_year", -1, "max"));
    case "burr-desc":
      return list.sort(byNumber("burr_diameter", -1, "max"));
    case "weight-asc":
      return list.sort(byNumber("weight", 1, "min"));
    case "capacity-desc":
      return list.sort(byNumber("capacity", -1, "max"));
    case "name":
      return list.sort(byName);
  }
}
