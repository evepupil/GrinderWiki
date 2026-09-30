"use client";

import { useMemo } from "react";
import { ALL_CATEGORY, categoryById } from "@/lib/catalog/categories";
import { filterParamNames, parseFilters, writeFilters, type FilterState } from "@/lib/catalog/filters";
import { DEFAULT_SORT, parseSort, type SortId } from "@/lib/catalog/sort";
import { useI18n } from "@/lib/i18n/provider";
import type { SiteModel } from "@/lib/site/model";
import { updateUrlSearch, useUrlSearch } from "@/lib/url-state";

export type ResultsLayout = "grid" | "table";

/** 表格列只认站点包里列出的参数，顺序按站点包排；没写或全不认识时用默认几列。 */
export function parseColumns(site: SiteModel, value: string | null): string[] {
  const wanted = new Set((value ?? "").split(","));
  const columns = site.display.table.columns.filter((key) => wanted.has(key));
  return columns.length > 0 ? columns : [...site.display.table.defaults];
}

function scrollToTop() {
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  window.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" });
}

/** 改条件的操作，全部写回网址，刷新和分享都能恢复。 */
function catalogActions(site: SiteModel) {
  const defaults = site.display.table.defaults;
  return {
    selectCategory(id: string, sort?: SortId) {
      updateUrlSearch((p) => {
        if (id === ALL_CATEGORY) p.delete("c");
        else p.set("c", id);
        if (sort !== undefined) {
          if (sort === DEFAULT_SORT) p.delete("sort");
          else p.set("sort", sort);
        }
      });
      scrollToTop();
    },
    applyFilters(filters: FilterState) {
      updateUrlSearch((p) => writeFilters(site, filters, p));
    },
    clearQuery() {
      updateUrlSearch((p) => p.delete("q"));
    },
    setQuery(query: string) {
      updateUrlSearch((p) => p.set("q", query));
      scrollToTop();
    },
    setSort(sort: SortId) {
      updateUrlSearch((p) => (sort === DEFAULT_SORT ? p.delete("sort") : p.set("sort", sort)), { replace: true });
    },
    setLayout(layout: ResultsLayout) {
      updateUrlSearch((p) => (layout === "grid" ? p.delete("view") : p.set("view", layout)), { replace: true });
    },
    setColumns(columns: readonly string[]) {
      const isDefault = columns.length === defaults.length && columns.every((key) => defaults.includes(key));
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
}

export type CatalogActions = ReturnType<typeof catalogActions>;

/** 从网址读出首页的全部条件：分类、关键词、筛选、排序，以及卡片还是表格、表格显示哪些列。 */
export function useCatalogState(knownBrands: readonly string[], knownCountries: readonly string[]) {
  const site = useI18n().site;
  const params = useUrlSearch();
  const filters = useMemo(
    () => parseFilters(site, params, knownBrands, knownCountries),
    [site, params, knownBrands, knownCountries],
  );
  const colsParam = params.get("cols");
  const columns = useMemo(() => parseColumns(site, colsParam), [site, colsParam]);
  const actions = useMemo(() => catalogActions(site), [site]);
  return {
    category: categoryById(site, params.get("c")),
    query: params.get("q") ?? "",
    filters,
    sort: parseSort(site, params.get("sort")),
    layout: (params.get("view") === "table" ? "table" : "grid") as ResultsLayout,
    columns,
    actions,
    /** 条件一变，「显示更多」就从头算。 */
    resetKey: ["c", "q", "sort", ...filterParamNames(site)].map((key) => params.get(key) ?? "").join("|"),
  };
}
