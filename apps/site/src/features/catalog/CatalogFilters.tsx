import { Dialog } from 'radix-ui';
import { useState } from 'react';
import type { ChangeEvent } from 'react';
import type { ButtonProps } from '../../components/ui/Button';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { cx } from '../../components/ui/cx';

interface CatalogFiltersProps {
  readonly brands: readonly string[];
  readonly selectedBrands: readonly string[];
  readonly includeDiscontinued: boolean;
  readonly onBrandsChange: (brands: readonly string[]) => void;
  readonly onIncludeDiscontinuedChange: (includeDiscontinued: boolean) => void;
  readonly onClearFilters: () => void;
}

interface BrandOptionsProps {
  readonly brands: readonly string[];
  readonly selectedBrands: readonly string[];
  readonly idPrefix: 'desktop' | 'mobile';
  readonly onBrandsChange: (brands: readonly string[]) => void;
}

function BrandOptions({ brands, selectedBrands, idPrefix, onBrandsChange }: BrandOptionsProps) {
  const [search, setSearch] = useState('');
  const filteredBrands = brands.filter((brand) =>
    brand.toLocaleLowerCase().includes(search.toLocaleLowerCase()),
  );

  const onSearch = (event: ChangeEvent<HTMLInputElement>) => {
    setSearch(event.currentTarget.value);
  };
  const onBrandToggle = (brand: string, checked: boolean) => {
    const nextBrands = checked
      ? [...selectedBrands, brand]
      : selectedBrands.filter((selected) => selected !== brand);
    onBrandsChange(nextBrands);
  };

  return (
    <div className="catalog-filters__brands" data-filter-brands>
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
            return (
              <li className="catalog-filters__option" key={brand}>
                <input
                  checked={selectedBrands.includes(brand)}
                  id={id}
                  onChange={(event) => {
                    onBrandToggle(brand, event.currentTarget.checked);
                  }}
                  type="checkbox"
                />
                <label htmlFor={id}>{brand}</label>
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

function FilterContent({
  brands,
  selectedBrands,
  includeDiscontinued,
  idPrefix,
  onBrandsChange,
  onIncludeDiscontinuedChange,
}: BrandOptionsProps & {
  readonly includeDiscontinued: boolean;
  readonly onIncludeDiscontinuedChange: (includeDiscontinued: boolean) => void;
}) {
  return (
    <>
      <section aria-labelledby={`${idPrefix}-brand-heading`} className="catalog-filters__group">
        <h3 className="catalog-filters__group-title" id={`${idPrefix}-brand-heading`}>
          Brand
        </h3>
        <BrandOptions
          brands={brands}
          selectedBrands={selectedBrands}
          idPrefix={idPrefix}
          onBrandsChange={onBrandsChange}
        />
      </section>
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
    </>
  );
}

export function CatalogFilters({
  brands,
  selectedBrands,
  includeDiscontinued,
  onBrandsChange,
  onIncludeDiscontinuedChange,
  onClearFilters,
}: CatalogFiltersProps) {
  const hasFilters = selectedBrands.length > 0 || includeDiscontinued;
  const clearButtonProps: Pick<ButtonProps, 'disabled' | 'onClick'> = {
    disabled: !hasFilters,
    onClick: onClearFilters,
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
        <FilterContent
          brands={brands}
          selectedBrands={selectedBrands}
          includeDiscontinued={includeDiscontinued}
          idPrefix="desktop"
          onBrandsChange={onBrandsChange}
          onIncludeDiscontinuedChange={onIncludeDiscontinuedChange}
        />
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
              <FilterContent
                brands={brands}
                selectedBrands={selectedBrands}
                includeDiscontinued={includeDiscontinued}
                idPrefix="mobile"
                onBrandsChange={onBrandsChange}
                onIncludeDiscontinuedChange={onIncludeDiscontinuedChange}
              />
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
