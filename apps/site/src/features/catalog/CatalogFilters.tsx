import { Dialog } from 'radix-ui';
import { useState } from 'react';
import type { ChangeEvent, ReactNode } from 'react';
import type {
  CatalogQuery,
  CategoryDefinition,
  FacetCounts,
  ParameterDefinition,
} from '@wiki-forge/catalog';
import { ParameterHelp } from '../../components/catalog/ParameterHelp';
import type { ButtonProps } from '../../components/ui/Button';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Select } from '../../components/ui/Select';
import { cx } from '../../components/ui/cx';
import { CatalogFilterRange } from './CatalogFilterRange';

interface CatalogFiltersProps {
  readonly category: CategoryDefinition;
  readonly brands: readonly string[];
  readonly selectedBrands: readonly string[];
  readonly includeDiscontinued: boolean;
  readonly ranges?: CatalogQuery['ranges'] | undefined;
  readonly selections?: CatalogQuery['selections'] | undefined;
  readonly flags?: CatalogQuery['flags'] | undefined;
  readonly facets?: FacetCounts | undefined;
  readonly onBrandsChange: (brands: readonly string[]) => void;
  readonly onIncludeDiscontinuedChange: (includeDiscontinued: boolean) => void;
  readonly onRangeChange: (
    key: string,
    value: { readonly min?: number; readonly max?: number } | undefined,
  ) => void;
  readonly onSelectionChange: (key: string, values: readonly string[]) => void;
  readonly onFlagChange: (key: string, value: boolean | undefined) => void;
  readonly onClearFilters: () => void;
}

interface FilterGroupProps {
  readonly title: string;
  readonly id: string;
  readonly active: boolean;
  readonly defaultOpen?: boolean;
  readonly headingExtra?: ReactNode;
  readonly children: ReactNode;
}

function FilterGroup({
  title,
  id,
  active,
  defaultOpen = false,
  headingExtra,
  children,
}: FilterGroupProps) {
  const [open, setOpen] = useState(defaultOpen || active);
  return (
    <details
      className="catalog-filters__group"
      open={open || active}
      onToggle={(event) => {
        setOpen(event.currentTarget.open);
      }}
    >
      <summary className="catalog-filters__summary">
        <h3 className="catalog-filters__group-title" id={id}>
          {title}
        </h3>
        {headingExtra}
      </summary>
      {children}
    </details>
  );
}

function facetCount(
  facets: FacetCounts | undefined,
  key: string,
  value: string,
): number | undefined {
  const values = facets?.[key];
  if (!values) return undefined;
  const alternate = value === 'true' ? '1' : value === 'false' ? '0' : value;
  return values[value] ?? values[alternate];
}

function BrandOptions({
  brands,
  selectedBrands,
  idPrefix,
  facets,
  onBrandsChange,
}: {
  readonly brands: readonly string[];
  readonly selectedBrands: readonly string[];
  readonly idPrefix: string;
  readonly facets?: FacetCounts | undefined;
  readonly onBrandsChange: (brands: readonly string[]) => void;
}) {
  const [search, setSearch] = useState('');
  const filteredBrands = brands.filter((brand) =>
    brand.toLocaleLowerCase().includes(search.toLocaleLowerCase()),
  );
  const onSearch = (event: ChangeEvent<HTMLInputElement>) => {
    setSearch(event.currentTarget.value);
  };

  return (
    <div className="catalog-filters__brands" data-filter-key="brand">
      {brands.length > 6 && (
        <Input
          aria-label="Find a brand"
          className="catalog-filters__search"
          onChange={onSearch}
          placeholder="Find a brand"
          value={search}
        />
      )}
      {filteredBrands.length > 0 ? (
        <ul className="catalog-filters__brand-list">
          {filteredBrands.map((brand, index) => {
            const id = `${idPrefix}-brand-${String(index)}`;
            const checked = selectedBrands.includes(brand);
            const count = facetCount(facets, 'brand', brand);
            return (
              <li className="catalog-filters__option" key={brand}>
                <input
                  checked={checked}
                  disabled={!checked && count === 0}
                  id={id}
                  onChange={(event) => {
                    const next = event.currentTarget.checked
                      ? [...selectedBrands, brand]
                      : selectedBrands.filter((selected) => selected !== brand);
                    onBrandsChange(next);
                  }}
                  type="checkbox"
                />
                <label htmlFor={id}>
                  {brand}
                  {count === undefined ? '' : ` (${String(count)})`}
                </label>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="catalog-filters__empty">No brands found.</p>
      )}
    </div>
  );
}

function ParameterOptions({
  definition,
  idPrefix,
  selected,
  flag,
  countFacets,
  onSelectionChange,
  onFlagChange,
}: {
  readonly definition: ParameterDefinition;
  readonly idPrefix: string;
  readonly selected: readonly string[];
  readonly flag: boolean | undefined;
  readonly countFacets?: FacetCounts | undefined;
  readonly onSelectionChange: (key: string, values: readonly string[]) => void;
  readonly onFlagChange: (key: string, value: boolean | undefined) => void;
}) {
  if (definition.type === 'boolean') {
    const yesCount = facetCount(countFacets, definition.key, 'true');
    const noCount = facetCount(countFacets, definition.key, 'false');
    return (
      <Select
        aria-label={definition.label}
        data-filter-key={definition.key}
        onChange={(event) => {
          const value = event.currentTarget.value;
          onFlagChange(definition.key, value === '' ? undefined : value === '1');
        }}
        value={flag === undefined ? '' : flag ? '1' : '0'}
      >
        <option value="">Any</option>
        <option disabled={flag !== true && yesCount === 0} value="1">
          Yes{yesCount === undefined ? '' : ` (${String(yesCount)})`}
        </option>
        <option disabled={flag !== false && noCount === 0} value="0">
          No{noCount === undefined ? '' : ` (${String(noCount)})`}
        </option>
      </Select>
    );
  }

  if (definition.type !== 'enum' && definition.type !== 'multiselect') return null;
  return (
    <ul className="catalog-filters__brand-list" data-filter-key={definition.key}>
      {definition.options.map((option, index) => {
        const id = `${idPrefix}-${definition.key}-${String(index)}`;
        const checked = selected.includes(option);
        const count = facetCount(countFacets, definition.key, option);
        return (
          <li className="catalog-filters__option" key={option}>
            <input
              checked={checked}
              disabled={!checked && count === 0}
              id={id}
              onChange={(event) => {
                const next = event.currentTarget.checked
                  ? [...selected, option]
                  : selected.filter((value) => value !== option);
                onSelectionChange(definition.key, next);
              }}
              type="checkbox"
            />
            <label htmlFor={id}>
              {option}
              {count === undefined ? '' : ` (${String(count)})`}
            </label>
          </li>
        );
      })}
    </ul>
  );
}

function FilterContent({
  category,
  brands,
  selectedBrands,
  includeDiscontinued,
  ranges,
  selections,
  flags,
  facets,
  idPrefix,
  onBrandsChange,
  onIncludeDiscontinuedChange,
  onRangeChange,
  onSelectionChange,
  onFlagChange,
}: Omit<CatalogFiltersProps, 'onClearFilters'> & { readonly idPrefix: 'desktop' | 'mobile' }) {
  const definitions = category.parameters.filter((parameter) => parameter.type !== 'text');
  const grouped = new Map<string, ParameterDefinition[]>();
  for (const definition of definitions) {
    const list = grouped.get(definition.group) ?? [];
    list.push(definition);
    grouped.set(definition.group, list);
  }
  const groupLabel = (key: string): string =>
    category.groups.find((group) => group.key === key)?.label ?? key;
  const activeInGroup = (items: readonly ParameterDefinition[]): boolean =>
    items.some((item) => {
      if (item.type === 'number') return ranges?.[item.key] !== undefined;
      if (item.type === 'boolean') return flags?.[item.key] !== undefined;
      return (selections?.[item.key]?.length ?? 0) > 0;
    });

  return (
    <>
      <FilterGroup
        active={selectedBrands.length > 0 || includeDiscontinued}
        defaultOpen
        id={`${idPrefix}-brand-heading`}
        title="Brand"
      >
        <BrandOptions
          brands={brands}
          selectedBrands={selectedBrands}
          idPrefix={idPrefix}
          facets={facets}
          onBrandsChange={onBrandsChange}
        />
        <div className="catalog-filters__option catalog-filters__discontinued">
          <input
            checked={includeDiscontinued}
            id={`${idPrefix}-include-discontinued`}
            onChange={(event) => {
              onIncludeDiscontinuedChange(event.currentTarget.checked);
            }}
            type="checkbox"
          />
          <label htmlFor={`${idPrefix}-include-discontinued`}>Include discontinued</label>
        </div>
      </FilterGroup>
      {[...grouped.entries()].map(([key, items]) => (
        <FilterGroup
          active={activeInGroup(items)}
          id={`${idPrefix}-${key}-heading`}
          key={key}
          title={groupLabel(key)}
        >
          <div className="catalog-filters__parameter-list">
            {items.map((definition) => (
              <div
                className="catalog-filters__parameter"
                data-filter-key={definition.key}
                key={definition.key}
              >
                <div className="catalog-filters__parameter-heading">
                  <span>{definition.label}</span>
                  <ParameterHelp definition={definition} />
                </div>
                {definition.type === 'number' ? (
                  <CatalogFilterRange
                    definition={definition}
                    key={`${definition.key}:${String(ranges?.[definition.key]?.min ?? '')}:${String(ranges?.[definition.key]?.max ?? '')}`}
                    onChange={(value) => {
                      onRangeChange(definition.key, value);
                    }}
                    value={ranges?.[definition.key]}
                  />
                ) : (
                  <ParameterOptions
                    definition={definition}
                    flag={flags?.[definition.key]}
                    idPrefix={idPrefix}
                    countFacets={facets}
                    selected={selections?.[definition.key] ?? []}
                    onFlagChange={onFlagChange}
                    onSelectionChange={onSelectionChange}
                  />
                )}
              </div>
            ))}
          </div>
        </FilterGroup>
      ))}
    </>
  );
}

export function CatalogFilters({
  category,
  brands,
  selectedBrands,
  includeDiscontinued,
  ranges,
  selections,
  flags,
  facets,
  onBrandsChange,
  onIncludeDiscontinuedChange,
  onRangeChange,
  onSelectionChange,
  onFlagChange,
  onClearFilters,
}: CatalogFiltersProps) {
  const hasFilters =
    selectedBrands.length > 0 ||
    includeDiscontinued ||
    Object.keys(ranges ?? {}).length > 0 ||
    Object.keys(selections ?? {}).length > 0 ||
    Object.keys(flags ?? {}).length > 0;
  const clearButtonProps: Pick<ButtonProps, 'disabled' | 'onClick'> = {
    disabled: !hasFilters,
    onClick: onClearFilters,
  };
  const contentProps = {
    category,
    brands,
    selectedBrands,
    includeDiscontinued,
    ranges,
    selections,
    flags,
    facets,
    onBrandsChange,
    onIncludeDiscontinuedChange,
    onRangeChange,
    onSelectionChange,
    onFlagChange,
  };

  return (
    <div className="catalog-filters">
      <aside aria-labelledby="desktop-filters-heading" className="catalog-filters__desktop">
        <div className="catalog-filters__heading-row">
          <h2 className="catalog-filters__title" id="desktop-filters-heading">
            Filters
          </h2>
          <Button {...clearButtonProps} size="compact" variant="ghost">
            Clear
          </Button>
        </div>
        <FilterContent {...contentProps} idPrefix="desktop" />
      </aside>

      <Dialog.Root>
        <Dialog.Trigger asChild>
          <Button aria-label="Filters" className="catalog-filters__trigger" variant="secondary">
            Filters
          </Button>
        </Dialog.Trigger>
        <Dialog.Portal>
          <Dialog.Overlay className="catalog-dialog-overlay" />
          <Dialog.Content className={cx('catalog-layer', 'catalog-filters__dialog')}>
            <div className="catalog-filters__dialog-header">
              <Dialog.Title className="catalog-filters__title">Filters</Dialog.Title>
              <Dialog.Close asChild>
                <Button aria-label="Close filters" variant="ghost">
                  Close
                </Button>
              </Dialog.Close>
            </div>
            <div className="catalog-filters__dialog-body">
              <FilterContent {...contentProps} idPrefix="mobile" />
              <Button
                {...clearButtonProps}
                className="catalog-filters__dialog-clear"
                variant="secondary"
              >
                Clear filters
              </Button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}
