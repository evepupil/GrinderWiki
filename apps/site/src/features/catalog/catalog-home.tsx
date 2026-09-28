"use client";

import { useCallback, useMemo, useState } from "react";
import { CompareToggle } from "@/components/catalog/card-actions";
import { ProductCard } from "@/components/catalog/product-card";
import { visibleCategories, type Category } from "@/lib/catalog/categories";
import { filterChips } from "@/lib/catalog/filter-chips";
import { activeFilterCount, matchesFilters } from "@/lib/catalog/filters";
import { matchesQuery } from "@/lib/catalog/search";
import { sortProducts } from "@/lib/catalog/sort";
import { productName } from "@/lib/catalog/specs";
import { computeSuperlatives } from "@/lib/catalog/superlatives";
import type { Product } from "@/lib/catalog/types";
import { BrowseSections } from "./browse-sections";
import { CategoryBar } from "./category-bar";
import { CompareBar, MAX_COMPARE } from "./compare-bar";
import { FilterDialog } from "./filter-dialog";
import { ResultsView, type ResultChip } from "./results-view";
import { catalogActions, useCatalogState } from "./use-catalog-state";

/**
 * 首页（产品列表页，功能 16.1）。没有任何条件时按 Airbnb 首页分组展示；
 * 选了分类、搜索或筛选后变成结果网格。全部条件都在网址里。
 */
export function CatalogHome({ products }: { products: readonly Product[] }) {
  const brands = useMemo(
    () => [...new Set(products.map((p) => p.brand))].sort((a, b) => a.localeCompare(b)),
    [products],
  );
  const { category, query, filters, sort } = useCatalogState(brands);
  const [compare, setCompare] = useState<string[]>([]);
  const [filtersOpen, setFiltersOpen] = useState(false);

  const available = useMemo(() => products.filter((p) => p.availability === "available"), [products]);
  const categories = useMemo(() => visibleCategories(available), [available]);
  const badges = useMemo(() => computeSuperlatives(available), [available]);
  const scope = useMemo(
    () => products.filter((p) => category.matches(p) && matchesQuery(p, query)),
    [products, category, query],
  );
  const results = useMemo(
    () =>
      sortProducts(
        scope.filter((p) => matchesFilters(p, filters)),
        sort,
      ),
    [scope, filters, sort],
  );

  const filterCount = activeFilterCount(filters);
  const browsing = category.id === "all" && query === "" && filterCount === 0;

  const toggleCompare = useCallback((slug: string) => {
    setCompare((current) => {
      if (current.includes(slug)) return current.filter((s) => s !== slug);
      return current.length >= MAX_COMPARE ? current : [...current, slug];
    });
  }, []);

  const compareFull = compare.length >= MAX_COMPARE;
  const renderCard = (product: Product, { priority }: { priority: boolean }) => {
    const selected = compare.includes(product.slug);
    return (
      <ProductCard
        product={product}
        badge={badges.get(product.slug)}
        priority={priority}
        action={
          <CompareToggle
            name={productName(product)}
            selected={selected}
            disabled={!selected && compareFull}
            onToggle={() => toggleCompare(product.slug)}
          />
        }
      />
    );
  };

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
        countWithout: products.filter((p) => category.matches(p) && matchesFilters(p, filters)).length,
      });
    }
    return list;
  }, [filters, query, scope, products, category]);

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
        <BrowseSections products={available} renderCard={renderCard} onSeeAll={catalogActions.selectCategory} />
      ) : (
        <ResultsView
          title={resultsTitle(results.length, category, query)}
          results={results}
          sort={sort}
          onSortChange={catalogActions.setSort}
          chips={chips}
          onClearAll={catalogActions.clearAll}
          renderCard={renderCard}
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
