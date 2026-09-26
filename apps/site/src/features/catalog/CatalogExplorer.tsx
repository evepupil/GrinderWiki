import type { CatalogPage, CatalogQuery, CategoryDefinition } from '@wiki-forge/catalog';
import { CatalogFilters } from './CatalogFilters';
import { CatalogPagination } from './CatalogPagination';
import { CatalogResults } from './CatalogResults';
import { CatalogToolbar } from './CatalogToolbar';
import { useCatalogState } from './use-catalog-state';

export interface CatalogExplorerProps {
  readonly initialPage: CatalogPage;
  readonly initialQuery: CatalogQuery;
  readonly category: CategoryDefinition;
  readonly brands: readonly string[];
  readonly databaseUrl: string;
}

export function CatalogExplorer({
  initialPage,
  initialQuery,
  category,
  brands,
  databaseUrl,
}: CatalogExplorerProps) {
  const state = useCatalogState({ initialPage, initialQuery, category, databaseUrl });

  return (
    <section className="catalog-page" data-catalog data-view-mode={state.view}>
      <h1 className="catalog-page__heading">
        <span>Coffee grinders</span>
        {!state.restoring && (
          <span className="catalog-page__count" data-result-count aria-live="polite">
            {state.page.total} {state.page.total === 1 ? 'grinder' : 'grinders'}
          </span>
        )}
      </h1>
      <div className="catalog-explorer__layout">
        <CatalogFilters
          brands={brands}
          selectedBrands={state.query.brands}
          includeDiscontinued={state.query.includeDiscontinued}
          onBrandsChange={state.setBrands}
          onIncludeDiscontinuedChange={state.setIncludeDiscontinued}
          onClearFilters={state.clearFilters}
        />
        <div className="catalog-explorer__main">
          <CatalogToolbar
            category={category}
            brands={state.query.brands}
            includeDiscontinued={state.query.includeDiscontinued}
            sortKey={state.query.sortKey}
            direction={state.query.direction}
            pageSize={state.query.pageSize}
            busy={state.busy}
            error={state.error}
            view={state.view}
            onBrandsChange={state.setBrands}
            onIncludeDiscontinuedChange={state.setIncludeDiscontinued}
            onSortChange={state.setSort}
            onPageSizeChange={state.setPageSize}
            onViewChange={state.setView}
            onClearFilters={state.clearFilters}
            onRetry={state.retry}
          />
          <CatalogResults
            products={state.restoring ? [] : state.page.products}
            category={category}
            busy={state.busy}
            view={state.view}
            hasError={state.error}
            onClearFilters={state.clearFilters}
          />
          {!state.restoring && <CatalogPagination page={state.page} onPageChange={state.setPage} />}
        </div>
      </div>
    </section>
  );
}
