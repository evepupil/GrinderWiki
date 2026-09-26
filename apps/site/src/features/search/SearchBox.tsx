import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { FocusEvent, KeyboardEvent } from 'react';
import type { CategoryDefinition } from '@wiki-forge/catalog';
import { Input } from '../../components/ui/Input';
import { useSearchSuggestions } from './use-search-suggestions';
import { productNouns } from '../catalog/product-nouns';

export interface SearchBoxProps {
  readonly databaseUrl: string;
  readonly category: CategoryDefinition;
  readonly brands: readonly string[];
}

export function SearchBox({ databaseUrl, category, brands }: SearchBoxProps) {
  const reactId = useId();
  const nouns = productNouns(category);
  const listboxId = `header-search-${reactId.replace(/:/g, '')}`;
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const { query, setQuery, status, suggestions } = useSearchSuggestions({
    databaseUrl,
    category,
    brands,
    scope: 'header-search',
    enabled: open,
    minLength: 2,
  });
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const matchingBrands = useMemo(
    () =>
      normalizedQuery.length >= 2
        ? brands.filter((brand) => brand.toLocaleLowerCase().includes(normalizedQuery)).slice(0, 8)
        : [],
    [brands, normalizedQuery],
  );
  const showPopup = open && query.trim().length >= 2;

  useEffect(() => {
    function onPointerDown(event: globalThis.PointerEvent) {
      if (event.target instanceof Node && !rootRef.current?.contains(event.target)) {
        setOpen(false);
      }
    }

    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, []);

  useEffect(() => {
    function onShortcut(event: globalThis.KeyboardEvent) {
      if (
        event.key !== '/' ||
        event.altKey ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        event.isComposing
      ) {
        return;
      }
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.isContentEditable ||
          target.closest('input, textarea, select, [contenteditable="true"]'))
      ) {
        return;
      }
      event.preventDefault();
      inputRef.current?.focus();
      setOpen(true);
    }

    window.addEventListener('keydown', onShortcut);
    return () => {
      window.removeEventListener('keydown', onShortcut);
    };
  }, []);

  function navigateToSearch() {
    window.location.href = `/?q=${encodeURIComponent(query.trim())}`;
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown' && showPopup) {
      event.preventDefault();
      setActiveIndex((current) => Math.min(current + 1, suggestions.length - 1));
    } else if (event.key === 'ArrowUp' && showPopup) {
      event.preventDefault();
      setActiveIndex((current) => (current <= 0 ? suggestions.length - 1 : current - 1));
    } else if (event.key === 'Escape') {
      setOpen(false);
      setActiveIndex(-1);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const selected = activeIndex >= 0 ? suggestions[activeIndex] : undefined;
      if (selected) window.location.href = `/products/${encodeURIComponent(selected.slug)}/`;
      else navigateToSearch();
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
    <div className="search-box" ref={rootRef} onBlur={onBlur}>
      <Input
        aria-label={`Search ${nouns.plural}`}
        aria-autocomplete="list"
        aria-controls={showPopup ? listboxId : undefined}
        aria-expanded={showPopup}
        aria-activedescendant={
          activeIndex >= 0 ? `${listboxId}-product-${activeIndex.toString()}` : undefined
        }
        autoComplete="off"
        className="search-box__input"
        onChange={(event) => {
          onChange(event.currentTarget.value);
        }}
        onFocus={onFocus}
        onKeyDown={onKeyDown}
        onPointerDown={onInputPointerDown}
        placeholder={`Search ${nouns.plural}…`}
        ref={inputRef}
        role="combobox"
        value={query}
      />
      {showPopup && (
        <div className="search-popover">
          {status === 'loading' && (
            <p className="search-popover__status" role="status">
              Searching…
            </p>
          )}
          {status === 'error' && (
            <p className="search-popover__status search-popover__status--error" role="status">
              Search is unavailable. Press Enter to search all {nouns.plural}.
            </p>
          )}
          {status === 'ready' && suggestions.length === 0 && matchingBrands.length === 0 && (
            <p className="search-popover__status" role="status">
              No matches found.
            </p>
          )}
          {status === 'ready' && suggestions.length > 0 && (
            <div className="search-popover__group">
              <p className="search-popover__heading">{nouns.plural}</p>
              <div
                className="search-popover__options"
                id={listboxId}
                role="listbox"
                aria-label={`${nouns.plural} suggestions`}
              >
                {suggestions.map((suggestion, index) => (
                  <a
                    aria-selected={activeIndex === index}
                    className="search-option"
                    href={`/products/${encodeURIComponent(suggestion.slug)}/`}
                    id={`${listboxId}-product-${index.toString()}`}
                    key={suggestion.slug}
                    onMouseEnter={() => {
                      setActiveIndex(index);
                    }}
                    role="option"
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
                  </a>
                ))}
              </div>
            </div>
          )}
          {matchingBrands.length > 0 && (
            <div aria-label="Matching brands" className="search-popover__group">
              <p className="search-popover__heading">Brands</p>
              <div className="search-brand-options">
                {matchingBrands.map((brand) => (
                  <a
                    className="search-brand-option"
                    href={`/?brand=${encodeURIComponent(brand)}`}
                    key={brand}
                  >
                    {brand}
                  </a>
                ))}
              </div>
            </div>
          )}
          {status === 'ready' && suggestions.length === 0 && matchingBrands.length > 0 && (
            <p className="search-popover__status" role="status">
              No matching products found.
            </p>
          )}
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
