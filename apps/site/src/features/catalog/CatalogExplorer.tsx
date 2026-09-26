import type { CatalogPage, CatalogQuery, CategoryDefinition } from '@wiki-forge/catalog';
import { CatalogFilters } from './CatalogFilters';
import { CatalogPagination } from './CatalogPagination';
import { CatalogResults } from './CatalogResults';
import { CatalogToolbar } from './CatalogToolbar';
import { ComparisonTray } from './ComparisonTray';
import { capitalizeNoun, productNouns } from './product-nouns';
import { useCatalogState } from './use-catalog-state';

export interface CatalogExplorerProps {
  readonly initialPage: CatalogPage;
  readonly initialQuery: CatalogQuery;
  readonly category: CategoryDefinition;
  readonly brands: readonly string[];
  readonly databaseUrl: string;
  readonly fixedBrand?: string;
  readonly heading?: string;
  readonly headingLevel?: 'h1' | 'h2';
}

export function CatalogExplorer({
  initialPage,
  initialQuery,
  category,
  brands,
  databaseUrl,
  fixedBrand,
  heading,
  headingLevel = 'h1',
}: CatalogExplorerProps) {
  const nouns = productNouns(category);
  const displayHeading = heading ?? capitalizeNoun(nouns.plural);
  const explorerBrands = fixedBrand === undefined ? brands : [fixedBrand];
  const state = useCatalogState({
    initialPage,
    initialQuery,
    category,
    databaseUrl,
    brands: explorerBrands,
    ...(fixedBrand === undefined ? {} : { fixedBrand }),
  });
  const Heading = headingLevel;

  return (
    <>
      <section
        className={`catalog-page${state.comparedSlugs.length > 0 ? ' catalog-page--has-comparison' : ''}`}
        data-catalog
        data-view-mode={state.view}
      >
        <Heading className="catalog-page__heading">
          <span>{displayHeading}</span>
          {!state.restoring && (
            <span className="catalog-page__count" data-result-count aria-live="polite">
              {state.page.total} {state.page.total === 1 ? nouns.singular : nouns.plural}
            </span>
          )}
        </Heading>
        {category.scenarios && category.scenarios.length > 0 && (
          <nav
            aria-label={`${capitalizeNoun(nouns.plural)} scenarios`}
            className="catalog-scenarios"
          >
            {category.scenarios.map((scenario) => (
              <button
                className="catalog-scenarios__button"
                key={scenario.id}
                onClick={() => {
                  state.setScenario(scenario);
                }}
                type="button"
              >
                {scenario.label}
              </button>
            ))}
          </nav>
        )}
        <div className="catalog-explorer__layout">
          <CatalogFilters
            brands={brands}
            category={category}
            facets={state.page.facets}
            flags={state.query.flags}
            includeDiscontinued={state.query.includeDiscontinued}
            onBrandsChange={state.setBrands}
            onClearFilters={state.clearFilters}
            onFlagChange={state.setFlag}
            onIncludeDiscontinuedChange={state.setIncludeDiscontinued}
            onRangeChange={state.setRange}
            onSelectionChange={state.setSelection}
            ranges={state.query.ranges}
            selections={state.query.selections}
            selectedBrands={state.query.brands}
          />
          <div className="catalog-explorer__main">
            <CatalogToolbar
              busy={state.busy}
              category={category}
              columns={state.columns}
              error={state.error}
              onClearFilters={state.clearFilters}
              onColumnsChange={state.setColumns}
              onPageSizeChange={state.setPageSize}
              onRemoveFilter={state.removeFilter}
              onRetry={state.retry}
              onSearchChange={state.setSearch}
              onSortChange={state.setSort}
              onViewChange={state.setView}
              query={state.query}
              view={state.view}
            />
            <CatalogResults
              busy={state.busy}
              category={category}
              columns={state.columns}
              comparedSlugs={state.comparedSlugs}
              hasError={state.error}
              onClearFilters={state.clearFilters}
              onComparedChange={state.setCompared}
              products={state.restoring ? [] : state.page.products}
              suggestions={state.page.suggestions}
              view={state.view}
            />
            {!state.restoring && (
              <CatalogPagination page={state.page} onPageChange={state.setPage} />
            )}
          </div>
        </div>
      </section>
      <ComparisonTray
        onRemove={state.removeCompared}
        products={state.comparedProducts}
        productNamePlural={nouns.plural}
        selectedSlugs={state.comparedSlugs}
      />
    </>
  );
}
