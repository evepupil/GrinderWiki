import type { CategoryDefinition } from '@wiki-forge/catalog';
import type { CatalogView } from './use-catalog-state';
import { Button } from '../../components/ui/Button';
import { Select } from '../../components/ui/Select';

interface CatalogToolbarProps {
  readonly category: CategoryDefinition;
  readonly brands: readonly string[];
  readonly includeDiscontinued: boolean;
  readonly sortKey: string;
  readonly direction: 'asc' | 'desc';
  readonly pageSize: number;
  readonly busy: boolean;
  readonly error: boolean;
  readonly view: CatalogView;
  readonly onBrandsChange: (brands: readonly string[]) => void;
  readonly onIncludeDiscontinuedChange: (includeDiscontinued: boolean) => void;
  readonly onSortChange: (sortKey: string, direction: 'asc' | 'desc') => void;
  readonly onPageSizeChange: (pageSize: number) => void;
  readonly onViewChange: (view: CatalogView) => void;
  readonly onClearFilters: () => void;
  readonly onRetry: () => void;
}

function sortValue(sortKey: string, direction: 'asc' | 'desc'): string {
  return `${sortKey}|${direction}`;
}

function sortLabel(key: string, label: string, direction: 'asc' | 'desc'): string {
  if (key === 'release_year') {
    return direction === 'desc' ? 'Newest first' : 'Oldest first';
  }
  return `${label}: ${direction === 'asc' ? 'low to high' : 'high to low'}`;
}

export function CatalogToolbar({
  category,
  brands,
  includeDiscontinued,
  sortKey,
  direction,
  pageSize,
  busy,
  error,
  view,
  onBrandsChange,
  onIncludeDiscontinuedChange,
  onSortChange,
  onPageSizeChange,
  onViewChange,
  onClearFilters,
  onRetry,
}: CatalogToolbarProps) {
  const sortableParameters = category.parameters.filter(
    (parameter) => parameter.type === 'number' && parameter.sortable,
  );
  const hasSelectedFilters = brands.length > 0 || includeDiscontinued;
  const selectedSort = sortValue(sortKey, direction);
  const currentSortIsDefined = sortableParameters.some((parameter) => parameter.key === sortKey);

  const handleSortChange = (value: string) => {
    const [nextSortKey, nextDirection] = value.split('|');
    if (nextSortKey && (nextDirection === 'asc' || nextDirection === 'desc')) {
      onSortChange(nextSortKey, nextDirection);
    }
  };

  return (
    <section aria-label="Catalog controls" className="catalog-toolbar">
      <div className="catalog-toolbar__summary-row">
        <div className="catalog-toolbar__conditions" data-selected-filters>
          {brands.map((brand) => (
            <span className="catalog-condition" data-filter-chip key={brand}>
              <span>Brand: {brand}</span>
              <button
                aria-label={`Remove ${brand} filter`}
                className="catalog-condition__remove"
                onClick={() => {
                  onBrandsChange(brands.filter((selected) => selected !== brand));
                }}
                type="button"
              >
                <span aria-hidden="true">×</span>
              </button>
            </span>
          ))}
          {includeDiscontinued && (
            <span className="catalog-condition" data-filter-chip>
              <span>Include discontinued</span>
              <button
                aria-label="Remove discontinued filter"
                className="catalog-condition__remove"
                onClick={() => {
                  onIncludeDiscontinuedChange(false);
                }}
                type="button"
              >
                <span aria-hidden="true">×</span>
              </button>
            </span>
          )}
          {hasSelectedFilters && (
            <Button
              className="catalog-toolbar__clear"
              onClick={onClearFilters}
              size="compact"
              variant="ghost"
            >
              Clear filters
            </Button>
          )}
        </div>
        <div className="catalog-toolbar__status">
          {busy && <span role="status">Updating results</span>}
          {error && (
            <div className="catalog-toolbar__error" data-query-error role="alert">
              <span>Couldn't update the results.</span>
              <Button onClick={onRetry} size="compact" variant="secondary">
                Retry
              </Button>
            </div>
          )}
        </div>
      </div>

      <div className="catalog-toolbar__controls">
        <label className="catalog-toolbar__field">
          <span>Sort by</span>
          <Select
            aria-describedby="catalog-sort-range-note"
            aria-label="Sort by"
            className="catalog-toolbar__select"
            onChange={(event) => {
              handleSortChange(event.currentTarget.value);
            }}
            value={selectedSort}
          >
            {!currentSortIsDefined && <option value={selectedSort}>Newest first</option>}
            {sortableParameters.map((parameter) => (
              <optgroup key={parameter.key} label={parameter.label}>
                <option value={sortValue(parameter.key, 'desc')}>
                  {sortLabel(parameter.key, parameter.label, 'desc')}
                </option>
                <option value={sortValue(parameter.key, 'asc')}>
                  {sortLabel(parameter.key, parameter.label, 'asc')}
                </option>
              </optgroup>
            ))}
          </Select>
          <span className="visually-hidden" id="catalog-sort-range-note">
            Ranges sort by their lower bound.
          </span>
        </label>
        <label className="catalog-toolbar__field catalog-toolbar__page-size">
          <span>Results per page</span>
          <Select
            aria-label="Results per page"
            className="catalog-toolbar__select"
            onChange={(event) => {
              onPageSizeChange(Number(event.currentTarget.value));
            }}
            value={String(pageSize)}
          >
            {[6, 12, 24, 48].map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
          </Select>
        </label>
        <div aria-label="View" className="catalog-view-switch" role="group">
          <Button
            aria-pressed={view === 'table'}
            className="catalog-view-switch__button"
            onClick={() => {
              onViewChange('table');
            }}
            variant={view === 'table' ? 'secondary' : 'ghost'}
          >
            Table
          </Button>
          <Button
            aria-pressed={view === 'cards'}
            className="catalog-view-switch__button"
            onClick={() => {
              onViewChange('cards');
            }}
            variant={view === 'cards' ? 'secondary' : 'ghost'}
          >
            Cards
          </Button>
        </div>
      </div>
    </section>
  );
}
