"use client";

import { useCallback, useMemo, useState } from "react";
import { CompareToggle } from "@/components/catalog/card-actions";
import { ProductCard } from "@/components/catalog/product-card";
import { visibleCategories, type Category } from "@/lib/catalog/categories";
import { filterChips } from "@/lib/catalog/filter-chips";
import { activeFilterCount, matchesFilters } from "@/lib/catalog/filters";
import { buildRankings } from "@/lib/catalog/rankings";
import { matchesQuery } from "@/lib/catalog/search";
import { popularComparisons } from "@/lib/catalog/similar";
import { sortProducts } from "@/lib/catalog/sort";
import { productName } from "@/lib/catalog/specs";
import { computeSuperlatives } from "@/lib/catalog/superlatives";
import type { Product } from "@/lib/catalog/types";
import { BrowseSections } from "./browse-sections";
import { CategoryBar } from "./category-bar";
import { CompareBar, MAX_COMPARE } from "./compare-bar";
import { FilterDialog } from "./filter-dialog";
import { ResultsTable } from "./results-table";
import { ResultsView, type ResultChip } from "./results-view";
import { catalogActions, useCatalogState } from "./use-catalog-state";

const NO_BRANDS: readonly string[] = [];

/**
 * 首页（产品列表页，功能 16.1）。没有任何条件时按 Airbnb 首页分组展示；
 * 选了分类、搜索或筛选后变成结果网格。全部条件都在网址里。
 * 传入品牌时就是品牌页的产品列表（功能 11.2）：只在这个品牌里筛，品牌条件固定。
 */
export function CatalogHome({ products, brand }: { products: readonly Product[]; brand?: string }) {
  const pool = useMemo(() => (brand ? products.filter((p) => p.brand === brand) : products), [products, brand]);
  const brands = useMemo(
    () => (brand ? NO_BRANDS : [...new Set(products.map((p) => p.brand))].sort((a, b) => a.localeCompare(b))),
    [products, brand],
  );
  const { category, query, filters, sort, layout, columns, resetKey } = useCatalogState(brands);
  const [compare, setCompare] = useState<string[]>([]);
  const [filtersOpen, setFiltersOpen] = useState(false);

  const available = useMemo(() => pool.filter((p) => p.availability === "available"), [pool]);
  const categories = useMemo(() => visibleCategories(available), [available]);
  // 「最轻」这类标签按全站比较：品牌页上也只标全站第一，和排行页、产品页说法一致。
  const badges = useMemo(() => computeSuperlatives(products.filter((p) => p.availability === "available")), [products]);
  const scope = useMemo(
    () => pool.filter((p) => category.matches(p) && matchesQuery(p, query)),
    [pool, category, query],
  );
  const results = useMemo(
    () =>
      sortProducts(
        scope.filter((p) => matchesFilters(p, filters)),
        sort,
      ),
    [scope, filters, sort],
  );
  const pairs = useMemo(() => (brand ? [] : popularComparisons(available, 3)), [available, brand]);
  const rankings = useMemo(
    () => (brand ? [] : buildRankings(available).filter((ranking) => ranking.scope === "all")),
    [available, brand],
  );

  const filterCount = activeFilterCount(filters);
  const browsing =
    brand === undefined && category.id === "all" && query === "" && filterCount === 0 && sort === "newest";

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
    const list: ResultChip[] = filterChips(filters).map((chip) => ({
      id: chip.id,
      label: chip.label,
      onRemove: () => catalogActions.applyFilters(chip.without),
      countWithout: scope.filter((p) => matchesFilters(p, chip.without)).length,
    }));
    if (query !== "") {
      list.unshift({
        id: "query",
        label: `“${query}”`,
        onRemove: catalogActions.clearQuery,
        countWithout: pool.filter((p) => category.matches(p) && matchesFilters(p, filters)).length,
      });
    }
    return list;
  }, [filters, query, scope, pool, category]);

  const compareItems = compare.flatMap((slug) => products.find((p) => p.slug === slug) ?? []);

  return (
    <>
      <CategoryBar
        categories={categories}
        active={category.id}
        onSelect={(id) => catalogActions.selectCategory(id)}
        filterCount={filterCount}
        onOpenFilters={() => setFiltersOpen(true)}
      />
      {browsing ? (
        <BrowseSections
          products={available}
          pairs={pairs}
          rankings={rankings}
          renderCard={renderCard}
          onSeeAll={catalogActions.selectCategory}
        />
      ) : (
        <ResultsView
          key={resetKey}
          title={resultsTitle(results.length, category, query)}
          headingLevel={brand ? "h2" : "h1"}
          results={results}
          sort={sort}
          onSortChange={catalogActions.setSort}
          layout={layout}
          onLayoutChange={catalogActions.setLayout}
          columns={columns}
          onColumnsChange={catalogActions.setColumns}
          chips={chips}
          onClearAll={catalogActions.clearAll}
          renderCard={renderCard}
          renderTable={(shown) => <ResultsTable products={shown} columns={columns} renderAction={renderToggle} />}
        />
      )}
      <FilterDialog
        open={filtersOpen}
        onOpenChange={setFiltersOpen}
        scope={scope}
        allProducts={products}
        brands={brands}
        filters={filters}
        onApply={catalogActions.applyFilters}
      />
      <CompareBar items={compareItems} onRemove={toggleCompare} onClear={() => setCompare([])} />
    </>
  );
}

function resultsTitle(count: number, category: Category, query: string): string {
  const noun = count === 1 ? category.plural.replace("grinders", "grinder") : category.plural;
  return query === "" ? `${count} ${noun}` : `${count} ${noun} matching “${query}”`;
}
