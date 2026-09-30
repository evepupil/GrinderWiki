"use client";

import { useCallback, useMemo, useState } from "react";
import { CompareToggle } from "@/components/catalog/card-actions";
import { ProductCard } from "@/components/catalog/product-card";
import { ALL_CATEGORY, categoryResults, visibleCategories, type Category } from "@/lib/catalog/categories";
import { countryName, type CountryShelf } from "@/lib/catalog/countries";
import { filterChips } from "@/lib/catalog/filter-chips";
import { activeFilterCount, matchesFilters } from "@/lib/catalog/filters";
import { buildRankings } from "@/lib/catalog/rankings";
import { didYouMean, matchesQuery } from "@/lib/catalog/search";
import { popularComparisons } from "@/lib/catalog/similar";
import { DEFAULT_SORT, sortProducts } from "@/lib/catalog/sort";
import { productName } from "@/lib/catalog/specs";
import { computeSuperlatives } from "@/lib/catalog/superlatives";
import type { Product } from "@/lib/catalog/types";
import { useI18n } from "@/lib/i18n/provider";
import type { I18n } from "@/lib/i18n/translator";
import { BrowseSections } from "./browse-sections";
import { CategoryBar } from "./category-bar";
import { CompareBar, MAX_COMPARE } from "./compare-bar";
import { FilterDialog } from "./filter-dialog";
import { ResultsTable } from "./results-table";
import { ResultsView, type ResultChip } from "./results-view";
import { useCatalogState } from "./use-catalog-state";

const NONE: readonly string[] = [];
const NO_COUNTRIES: readonly CountryShelf[] = [];

/**
 * 首页（产品列表页，功能 16.1）。没有任何条件时按 Airbnb 首页分组展示；
 * 选了分类、搜索或筛选后变成结果网格。全部条件都在网址里。
 * 传入 onlyBrands 时只在这几个品牌里筛：品牌页（功能 11.2）传一个品牌，国家页传这个国家的全部品牌。
 * 只剩一个品牌或一个国家时，筛选里就不再出现那一组。countries 是首页「按国家看」的入口，只有首页传。
 */
export function CatalogHome({
  products,
  onlyBrands,
  countries: countryShelves = NO_COUNTRIES,
}: {
  products: readonly Product[];
  onlyBrands?: readonly string[];
  countries?: readonly CountryShelf[];
}) {
  const i18n = useI18n();
  const site = i18n.site;
  const restricted = onlyBrands !== undefined;
  const pool = useMemo(
    () => (onlyBrands ? products.filter((p) => onlyBrands.includes(p.brand)) : products),
    [products, onlyBrands],
  );
  const brands = useMemo(() => {
    const names = [...new Set(pool.map((p) => p.brand))].sort((a, b) => a.localeCompare(b));
    return names.length > 1 ? names : NONE;
  }, [pool]);
  const countries = useMemo(() => {
    const codes = [...new Set(pool.flatMap((p) => (p.brandCountry === null ? [] : [p.brandCountry])))];
    return codes.length > 1
      ? codes.sort((a, b) => countryName(i18n, a).localeCompare(countryName(i18n, b), i18n.locale.tag))
      : NONE;
  }, [pool, i18n]);
  const { category, query, filters, sort, layout, columns, actions, resetKey } = useCatalogState(brands, countries);
  const [compare, setCompare] = useState<string[]>([]);
  const [filtersOpen, setFiltersOpen] = useState(false);

  const available = useMemo(() => pool.filter((p) => p.availability === "available"), [pool]);
  const categories = useMemo(() => visibleCategories(site, available), [site, available]);
  // 「最轻」这类标签按全站比较：品牌页上也只标全站第一，和排行页、产品页说法一致。
  const badges = useMemo(
    () =>
      computeSuperlatives(
        site,
        products.filter((p) => p.availability === "available"),
      ),
    [site, products],
  );
  const scope = useMemo(
    () => pool.filter((p) => category.matches(p) && matchesQuery(p, query)),
    [pool, category, query],
  );
  const results = useMemo(
    () =>
      sortProducts(
        site,
        scope.filter((p) => matchesFilters(site, p, filters)),
        sort,
      ),
    [site, scope, filters, sort],
  );
  const pairs = useMemo(
    () => (restricted ? [] : popularComparisons(site, available, 3)),
    [site, available, restricted],
  );
  const rankings = useMemo(
    () => (restricted ? [] : buildRankings(site, available).filter((ranking) => ranking.scope === "all")),
    [site, available, restricted],
  );

  // 搜索词在这批产品里一款都对不上时，才猜是不是拼错了（功能 9.5）。
  const corrections = useMemo(
    () => (query !== "" && !pool.some((p) => matchesQuery(p, query)) ? didYouMean(pool, query) : []),
    [pool, query],
  );

  const filterCount = activeFilterCount(filters);
  const browsing =
    !restricted && category.id === ALL_CATEGORY && query === "" && filterCount === 0 && sort === DEFAULT_SORT;

  const toggleCompare = useCallback((slug: string) => {
    setCompare((current) => {
      if (current.includes(slug)) return current.filter((s) => s !== slug);
      return current.length >= MAX_COMPARE ? current : [...current, slug];
    });
  }, []);

  const compareFull = compare.length >= MAX_COMPARE;
  const renderToggle = (product: Product) => {
    const selected = compare.includes(product.slug);
    return (
      <CompareToggle
        name={productName(product)}
        selected={selected}
        disabled={!selected && compareFull}
        onToggle={() => toggleCompare(product.slug)}
      />
    );
  };
  const renderCard = (product: Product, { priority }: { priority: boolean }) => (
    <ProductCard
      product={product}
      badge={badges.get(product.slug)}
      priority={priority}
      action={renderToggle(product)}
    />
  );

  const chips = useMemo<ResultChip[]>(() => {
    const list: ResultChip[] = filterChips(i18n, filters).map((chip) => ({
      id: chip.id,
      label: chip.label,
      onRemove: () => actions.applyFilters(chip.without),
      countWithout: scope.filter((p) => matchesFilters(site, p, chip.without)).length,
    }));
    if (query !== "") {
      list.unshift({
        id: "query",
        label: i18n.t("catalog.query", { query }),
        onRemove: actions.clearQuery,
        countWithout: pool.filter((p) => category.matches(p) && matchesFilters(site, p, filters)).length,
      });
    }
    return list;
  }, [i18n, site, actions, filters, query, scope, pool, category]);

  const compareItems = compare.flatMap((slug) => products.find((p) => p.slug === slug) ?? []);

  return (
    <>
      <CategoryBar
        categories={categories}
        active={category.id}
        onSelect={(id) => actions.selectCategory(id)}
        filterCount={filterCount}
        onOpenFilters={() => setFiltersOpen(true)}
      />
      {browsing ? (
        <BrowseSections
          products={available}
          pairs={pairs}
          rankings={rankings}
          countries={countryShelves}
          renderCard={renderCard}
          onSeeAll={actions.selectCategory}
        />
      ) : (
        <ResultsView
          key={resetKey}
          title={resultsTitle(i18n, results.length, category, query)}
          headingLevel={restricted ? "h2" : "h1"}
          results={results}
          sort={sort}
          onSortChange={actions.setSort}
          layout={layout}
          onLayoutChange={actions.setLayout}
          columns={columns}
          onColumnsChange={actions.setColumns}
          chips={chips}
          onClearAll={actions.clearAll}
          corrections={corrections}
          onCorrect={actions.setQuery}
          renderCard={renderCard}
          renderTable={(shown) => (
            <ResultsTable
              products={shown}
              columns={columns}
              sort={sort}
              onSortChange={actions.setSort}
              renderAction={renderToggle}
            />
          )}
        />
      )}
      <FilterDialog
        open={filtersOpen}
        onOpenChange={setFiltersOpen}
        scope={scope}
        allProducts={products}
        brands={brands}
        countries={countries}
        filters={filters}
        onApply={actions.applyFilters}
      />
      <CompareBar items={compareItems} onRemove={toggleCompare} onClear={() => setCompare([])} />
    </>
  );
}

function resultsTitle(i18n: I18n, count: number, category: Category, query: string): string {
  const results = categoryResults(i18n, category.id, count);
  return query === "" ? results : i18n.t("catalog.matching", { results, query });
}
