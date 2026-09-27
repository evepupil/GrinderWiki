import { useEffect, useState } from 'react';
import type { CatalogQuery, CategoryDefinition, ParameterDefinition } from '@wiki-forge/catalog';
import { filterUnit, toDisplayFilter } from '@wiki-forge/catalog';
import type { CatalogView } from './use-catalog-state';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Select } from '../../components/ui/Select';

interface CatalogToolbarProps {
  readonly category: CategoryDefinition;
  readonly query: CatalogQuery;
  readonly columns: readonly string[];
  readonly busy: boolean;
  readonly error: boolean;
  readonly view: CatalogView;
  readonly onSearchChange: (search: string) => void;
  readonly onColumnsChange: (columns: readonly string[]) => void;
  readonly onSortChange: (sortKey: string, direction: 'asc' | 'desc') => void;
  readonly onPageSizeChange: (pageSize: number) => void;
  readonly onViewChange: (view: CatalogView) => void;
  readonly onRemoveFilter: (key: string, value?: string) => void;
  readonly onClearFilters: () => void;
  readonly onRetry: () => void;
}

function sortValue(sortKey: string, direction: 'asc' | 'desc'): string {
  return `${sortKey}|${direction}`;
}

function sortLabel(key: string, label: string, direction: 'asc' | 'desc'): string {
  if (key === 'release_year') return direction === 'desc' ? 'Newest first' : 'Oldest first';
  return `${label}: ${direction === 'asc' ? 'low to high' : 'high to low'}`;
}

function rangeText(value: number, definition: ParameterDefinition): string {
  const shown = Number(toDisplayFilter(value, definition).toPrecision(6));
  const unit = filterUnit(definition) ?? '';
  return `${String(shown)}${unit ? ` ${unit}` : ''}`;
}

export function CatalogToolbar({
  category,
  query,
  columns,
  busy,
  error,
  view,
  onSearchChange,
  onColumnsChange,
  onSortChange,
  onPageSizeChange,
  onViewChange,
  onRemoveFilter,
  onClearFilters,
  onRetry,
}: CatalogToolbarProps) {
  const [searchDraft, setSearchDraft] = useState(query.search ?? '');
  const [syncedSearch, setSyncedSearch] = useState(query.search ?? '');
  if (syncedSearch !== (query.search ?? '')) {
    const nextSearch = query.search ?? '';
    setSyncedSearch(nextSearch);
    setSearchDraft(nextSearch);
  }
  useEffect(() => {
    if (searchDraft === (query.search ?? '')) return;
    const timer = window.setTimeout(() => {
      onSearchChange(searchDraft);
    }, 250);
    return () => {
      window.clearTimeout(timer);
    };
  }, [onSearchChange, query.search, searchDraft]);

  const sortableParameters = category.parameters.filter(
    (parameter) => parameter.type === 'number' && parameter.sortable,
  );
  const selectedSort = sortValue(query.sortKey, query.direction);
  const currentSortIsDefined = sortableParameters.some(
    (parameter) => parameter.key === query.sortKey,
  );
  const hasSelectedFilters =
    query.brands.length > 0 ||
    query.includeDiscontinued ||
    Boolean(query.search) ||
    Object.keys(query.ranges ?? {}).length > 0 ||
    Object.keys(query.selections ?? {}).length > 0 ||
    Object.keys(query.flags ?? {}).length > 0;
  const hasSummaryContent = hasSelectedFilters || busy || error;
  const handleSortChange = (value: string) => {
    const [nextSortKey, nextDirection] = value.split('|');
    if (nextSortKey && (nextDirection === 'asc' || nextDirection === 'desc'))
      onSortChange(nextSortKey, nextDirection);
  };
  const condition = (text: string, key: string, value?: string) => (
    <span className="catalog-condition" data-filter-chip key={`${key}:${value ?? ''}:${text}`}>
      <span>{text}</span>
      <button
        aria-label={`Remove ${text} filter`}
        className="catalog-condition__remove"
        onClick={() => {
          onRemoveFilter(key, value);
        }}
        type="button"
      >
        <span aria-hidden="true">×</span>
      </button>
    </span>
  );

  return (
    <section aria-label="Catalog controls" className="catalog-toolbar">
      {hasSummaryContent && (
        <div className="catalog-toolbar__summary-row">
          <div className="catalog-toolbar__conditions" data-selected-filters>
            {query.brands.map((brand) => condition(`Brand: ${brand}`, 'brand', brand))}
            {query.includeDiscontinued && condition('Include discontinued', 'archived')}
            {query.search && condition(`Search: ${query.search}`, 'search')}
            {Object.entries(query.ranges ?? {}).flatMap(([key, range]) => {
              const definition = category.parameters.find((parameter) => parameter.key === key);
              if (!definition) return [];
              const parts = [
                range.min === undefined ? '' : `Min ${rangeText(range.min, definition)}`,
                range.max === undefined ? '' : `Max ${rangeText(range.max, definition)}`,
              ]
                .filter(Boolean)
                .join(' – ');
              return [condition(`${definition.label}: ${parts}`, `range:${key}`)];
            })}
            {Object.entries(query.selections ?? {}).flatMap(([key, values]) => {
              const definition = category.parameters.find((parameter) => parameter.key === key);
              return values.map((value) =>
                condition(`${definition?.label ?? key}: ${value}`, `selection:${key}`, value),
              );
            })}
            {Object.entries(query.flags ?? {}).map(([key, value]) => {
              const definition = category.parameters.find((parameter) => parameter.key === key);
              return condition(
                `${definition?.label ?? key}: ${value ? 'Yes' : 'No'}`,
                `flag:${key}`,
              );
            })}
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
      )}

      <div className="catalog-toolbar__controls">
        <label className="catalog-toolbar__field catalog-toolbar__search-field">
          <span className="visually-hidden">Filter results</span>
          <Input
            aria-label="Filter results"
            data-filter-key="search"
            onChange={(event) => {
              setSearchDraft(event.currentTarget.value);
            }}
            placeholder="Search model names"
            value={searchDraft}
          />
        </label>
        <label className="catalog-toolbar__field">
          <span className="visually-hidden">Sort by</span>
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
          <span className="visually-hidden">Results per page</span>
          <Select
            aria-label="Results per page"
            className="catalog-toolbar__select"
            onChange={(event) => {
              onPageSizeChange(Number(event.currentTarget.value));
            }}
            value={String(query.pageSize)}
          >
            {[6, 12, 24, 48].map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
          </Select>
        </label>
        <details className="catalog-columns-menu">
          <summary aria-label="Columns" className="catalog-columns-menu__trigger">
            Columns
          </summary>
          <div aria-label="Visible columns" className="catalog-columns-menu__panel">
            {category.parameters.map((parameter) => {
              const selected = columns.includes(parameter.key);
              return (
                <label className="catalog-columns-menu__option" key={parameter.key}>
                  <input
                    checked={selected}
                    disabled={!selected && columns.length >= 8}
                    onChange={(event) => {
                      const next = event.currentTarget.checked
                        ? [...columns, parameter.key]
                        : columns.filter((key) => key !== parameter.key);
                      onColumnsChange(next);
                    }}
                    type="checkbox"
                  />
                  <span>{parameter.label}</span>
                </label>
              );
            })}
          </div>
        </details>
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
