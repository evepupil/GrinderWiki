import { useEffect, useId, useRef, useState } from 'react';
import type { FocusEvent, KeyboardEvent } from 'react';
import type { CategoryDefinition } from '@wiki-forge/catalog';
import { Input } from '../../components/ui/Input';
import { useSearchSuggestions } from './use-search-suggestions';
import { productNouns } from '../catalog/product-nouns';

export interface ProductPickerProps {
  readonly databaseUrl: string;
  readonly category: CategoryDefinition;
  readonly brands: readonly string[];
  readonly excludeSlugs: readonly string[];
  readonly onSelect: (slug: string) => void;
  readonly label: string;
}

export function ProductPicker({
  databaseUrl,
  category,
  brands,
  excludeSlugs,
  onSelect,
  label,
}: ProductPickerProps) {
  const reactId = useId();
  const nouns = productNouns(category);
  const listboxId = `compare-search-${reactId.replace(/:/g, '')}`;
  const rootRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const { query, setQuery, status, suggestions } = useSearchSuggestions({
    databaseUrl,
    category,
    brands,
    scope: 'compare-search',
    enabled: open,
  });
  const availableSuggestions = suggestions.filter(
    (suggestion) => !excludeSlugs.includes(suggestion.slug),
  );

  useEffect(() => {
    function onPointerDown(event: globalThis.PointerEvent) {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) setOpen(false);
    }

    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, []);

  function select(slug: string) {
    onSelect(slug);
    setQuery('');
    setOpen(false);
    setActiveIndex(-1);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown' && open) {
      event.preventDefault();
      setActiveIndex((current) => Math.min(current + 1, availableSuggestions.length - 1));
    } else if (event.key === 'ArrowUp' && open) {
      event.preventDefault();
      setActiveIndex((current) => (current <= 0 ? availableSuggestions.length - 1 : current - 1));
    } else if (event.key === 'Escape') {
      setOpen(false);
      setActiveIndex(-1);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const selected = activeIndex >= 0 ? availableSuggestions[activeIndex] : undefined;
      if (selected) select(selected.slug);
    }
  }

  function onBlur(event: FocusEvent<HTMLDivElement>) {
    if (
      !(event.relatedTarget instanceof Node) ||
      !event.currentTarget.contains(event.relatedTarget)
    ) {
      setOpen(false);
    }
  }

  function onChange(value: string) {
    setQuery(value);
    setActiveIndex(-1);
    setOpen(true);
  }

  function onFocus() {
    setOpen(true);
  }

  function onInputPointerDown() {
    setOpen(true);
  }

  return (
    <div className="product-picker" onBlur={onBlur} ref={rootRef}>
      <Input
        aria-label={label}
        aria-activedescendant={
          activeIndex >= 0 ? `${listboxId}-option-${activeIndex.toString()}` : undefined
        }
        aria-autocomplete="list"
        aria-controls={open ? listboxId : undefined}
        aria-expanded={open}
        autoComplete="off"
        className="search-box__input"
        onChange={(event) => {
          onChange(event.currentTarget.value);
        }}
        onFocus={onFocus}
        onKeyDown={onKeyDown}
        onPointerDown={onInputPointerDown}
        placeholder={`Search ${nouns.plural}…`}
        role="combobox"
        value={query}
      />
      {open && (
        <div className="search-popover">
          {status === 'loading' && (
            <p className="search-popover__status" role="status">
              Searching…
            </p>
          )}
          {status === 'error' && (
            <p className="search-popover__status search-popover__status--error" role="status">
              Search is unavailable.
            </p>
          )}
          {status === 'ready' && availableSuggestions.length === 0 && (
            <p className="search-popover__status" role="status">
              No matching {nouns.plural} found.
            </p>
          )}
          <div className="search-popover__options" id={listboxId} role="listbox" aria-label={label}>
            {availableSuggestions.map((suggestion, index) => (
              <button
                aria-selected={activeIndex === index}
                className="search-option"
                id={`${listboxId}-option-${index.toString()}`}
                key={suggestion.slug}
                onClick={() => {
                  select(suggestion.slug);
                }}
                onMouseEnter={() => {
                  setActiveIndex(index);
                }}
                onMouseDown={(event) => {
                  event.preventDefault();
                }}
                role="option"
                tabIndex={-1}
                type="button"
              >
                <SuggestionImage
                  alt={`${suggestion.brand} ${suggestion.model}`}
                  imageUrl={suggestion.imageUrl}
                />
                <span className="search-option__copy">
                  <span className="search-option__model">{suggestion.model}</span>
                  <span className="search-option__brand">{suggestion.brand}</span>
                </span>
                {suggestion.match === 'near' && (
                  <span className="search-option__match">Similar names</span>
                )}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function SuggestionImage({
  imageUrl,
  alt,
}: {
  readonly imageUrl: string | null;
  readonly alt: string;
}) {
  return imageUrl ? (
    <img alt={alt} className="search-option__image" loading="lazy" src={imageUrl} />
  ) : (
    <span aria-hidden="true" className="search-option__image search-option__image--empty" />
  );
}
