"use client";

import { useMemo } from "react";
import { categoryById, type CategoryId } from "@/lib/catalog/categories";
import { parseFilters, writeFilters, type FilterState } from "@/lib/catalog/filters";
import { parseSort, type SortId } from "@/lib/catalog/sort";
import { updateUrlSearch, useUrlSearch } from "@/lib/url-state";

/** 从网址读出首页的全部条件：分类、关键词、筛选和排序。 */
export function useCatalogState(knownBrands: readonly string[]) {
  const params = useUrlSearch();
  const filters = useMemo(() => parseFilters(params, knownBrands), [params, knownBrands]);
  return {
    category: categoryById(params.get("c")),
    query: params.get("q") ?? "",
    filters,
    sort: parseSort(params.get("sort")),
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
  setSort(sort: SortId) {
    updateUrlSearch((p) => (sort === "newest" ? p.delete("sort") : p.set("sort", sort)), { replace: true });
  },
  clearAll() {
    updateUrlSearch((p) => {
      for (const key of [...p.keys()]) p.delete(key);
    });
    scrollToTop();
  },
};
