"use client";

import { useMemo } from "react";
import { categoryById, type CategoryId } from "@/lib/catalog/categories";
import { parseFilters, writeFilters, type FilterState } from "@/lib/catalog/filters";
import { parseSort, type SortId } from "@/lib/catalog/sort";
import { updateUrlSearch, useUrlSearch } from "@/lib/url-state";
import { DEFAULT_COLUMNS, TABLE_COLUMNS } from "./results-table";
import type { ResultsLayout } from "./results-view";

/** 表格列只认白名单里的参数，顺序按白名单排；没写或全不认识时用默认几列。 */
export function parseColumns(value: string | null): string[] {
  const wanted = new Set((value ?? "").split(","));
  const columns = TABLE_COLUMNS.filter((key) => wanted.has(key));
  return columns.length > 0 ? columns : [...DEFAULT_COLUMNS];
}

/** 从网址读出首页的全部条件：分类、关键词、筛选、排序，以及卡片还是表格、表格显示哪些列。 */
export function useCatalogState(knownBrands: readonly string[], knownCountries: readonly string[]) {
  const params = useUrlSearch();
  const filters = useMemo(
    () => parseFilters(params, knownBrands, knownCountries),
    [params, knownBrands, knownCountries],
  );
  const colsParam = params.get("cols");
  const columns = useMemo(() => parseColumns(colsParam), [colsParam]);
  return {
    category: categoryById(params.get("c")),
    query: params.get("q") ?? "",
    filters,
    sort: parseSort(params.get("sort")),
    layout: (params.get("view") === "table" ? "table" : "grid") as ResultsLayout,
    columns,
    /** 条件一变，「显示更多」就从头算。 */
    resetKey: [
      "c",
      "q",
      "sort",
      "brand",
      "country",
      "type",
      "shape",
      "adjustment",
      "burr",
      "weight",
      "scale",
      "availability",
    ]
      .map((key) => params.get(key) ?? "")
      .join("|"),
  };
}

function scrollToTop() {
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  window.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" });
}

/** 改条件的操作，全部写回网址，刷新和分享都能恢复。 */
export const catalogActions = {
  selectCategory(id: CategoryId, sort?: SortId) {
    updateUrlSearch((p) => {
      if (id === "all") p.delete("c");
      else p.set("c", id);
      if (sort !== undefined) {
        if (sort === "newest") p.delete("sort");
        else p.set("sort", sort);
      }
    });
    scrollToTop();
  },
  applyFilters(filters: FilterState) {
    updateUrlSearch((p) => writeFilters(filters, p));
  },
  clearQuery() {
    updateUrlSearch((p) => p.delete("q"));
  },
  setQuery(query: string) {
    updateUrlSearch((p) => p.set("q", query));
    scrollToTop();
  },
  setSort(sort: SortId) {
    updateUrlSearch((p) => (sort === "newest" ? p.delete("sort") : p.set("sort", sort)), { replace: true });
  },
  setLayout(layout: ResultsLayout) {
    updateUrlSearch((p) => (layout === "grid" ? p.delete("view") : p.set("view", layout)), { replace: true });
  },
  setColumns(columns: readonly string[]) {
    const isDefault =
      columns.length === DEFAULT_COLUMNS.length && columns.every((key) => DEFAULT_COLUMNS.includes(key));
    updateUrlSearch((p) => (isDefault ? p.delete("cols") : p.set("cols", columns.join(","))), { replace: true });
  },
  clearAll() {
    updateUrlSearch((p) => {
      // 清空的是筛选条件；卡片还是表格、显示哪些列属于看法，保留。
      for (const key of [...p.keys()]) if (key !== "view" && key !== "cols") p.delete(key);
    });
    scrollToTop();
  },
};
