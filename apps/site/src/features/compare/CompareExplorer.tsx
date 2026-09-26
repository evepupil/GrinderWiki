import { useCallback, useEffect, useRef, useState } from 'react';
import { comparisonFromSearch, comparisonToSearch, normalizeComparison } from '@wiki-forge/catalog';
import type { CategoryDefinition, PublicProduct } from '@wiki-forge/catalog';
import { Button } from '../../components/ui/Button';
import { ProductPicker } from '../search/ProductPicker';
import { acquireCatalogClient } from '../../workers/shared-catalog-client';
import { CompareTable } from './CompareTable';

interface CompareExplorerProps {
  databaseUrl: string;
  category: CategoryDefinition;
  brands: readonly string[];
}

interface ProductService {
  products(slugs: readonly string[]): Promise<readonly PublicProduct[]>;
}

type PickerTarget = 'add' | number | null;

function selectedKey(slugs: readonly string[]): string {
  return JSON.stringify(slugs);
}

function comparisonUrl(slugs: readonly string[]): string {
  const search = comparisonToSearch(slugs);
  return `${window.location.pathname}${search ? `?${search}` : ''}${window.location.hash}`;
}

function commitUrl(slugs: readonly string[], mode: 'push' | 'replace'): void {
  const target = comparisonUrl(slugs);
  if (mode === 'push') window.history.pushState(window.history.state, '', target);
  else window.history.replaceState(window.history.state, '', target);
}

function fullName(product: PublicProduct | undefined): string {
  return product ? `${product.brand} ${product.model}` : 'Unavailable product';
}

function relatedSlugsFor(
  slugs: readonly string[],
  productsBySlug: Readonly<Record<string, PublicProduct>>,
): string[] {
  const seen = new Set(slugs);
  const related: string[] = [];
  for (const slug of slugs) {
    for (const relatedSlug of productsBySlug[slug]?.enrichment?.relatedSlugs ?? []) {
      if (seen.has(relatedSlug)) continue;
      seen.add(relatedSlug);
      related.push(relatedSlug);
      if (related.length === 4) return related;
    }
  }
  return related;
}

export function CompareExplorer({ databaseUrl, category, brands }: CompareExplorerProps) {
  const productName = category.productName ?? 'product';
  const productNames = category.productNamePlural ?? 'products';
  const [slugs, setSlugs] = useState<string[]>([]);
  const [productsBySlug, setProductsBySlug] = useState<Readonly<Record<string, PublicProduct>>>({});
  const [relatedProducts, setRelatedProducts] = useState<readonly PublicProduct[]>([]);
  const [relatedError, setRelatedError] = useState(false);
  const [relatedBusy, setRelatedBusy] = useState(false);
  const [pickerTarget, setPickerTarget] = useState<PickerTarget>('add');
  const [onlyDifferences, setOnlyDifferences] = useState(false);
  const [busy, setBusy] = useState(false);
  const [hasError, setHasError] = useState(false);
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const [copyMessage, setCopyMessage] = useState('');
  const [showLinkFallback, setShowLinkFallback] = useState(false);
  const selectedRef = useRef<string[]>([]);
  const clientRef = useRef<ProductService | null>(null);
  const requestIdRef = useRef(0);
  const relatedRequestIdRef = useRef(0);
  const fallbackInputRef = useRef<HTMLInputElement>(null);
  const copyTimerRef = useRef<number | undefined>(undefined);

  const loadRelatedProducts = useCallback(
    (
      selectedSlugs: readonly string[],
      selectedProducts: Readonly<Record<string, PublicProduct>>,
      selectionRequestId: number,
      retry = false,
    ) => {
      const relatedRequestId = relatedRequestIdRef.current + 1;
      relatedRequestIdRef.current = relatedRequestId;
      const requestedSlugs = relatedSlugsFor(selectedSlugs, selectedProducts);
      setRelatedProducts([]);
      if (!retry) setRelatedError(false);
      if (requestedSlugs.length === 0) {
        setRelatedBusy(false);
        setRelatedError(false);
        return;
      }

      const client = clientRef.current;
      if (client === null) {
        setRelatedBusy(false);
        setRelatedError(true);
        return;
      }

      setRelatedBusy(true);
      void client.products(requestedSlugs.slice(0, 4)).then(
        (products) => {
          if (
            requestIdRef.current !== selectionRequestId ||
            relatedRequestIdRef.current !== relatedRequestId
          ) {
            return;
          }
          const selected = new Set(selectedSlugs);
          const requested = new Set(requestedSlugs);
          const seen = new Set<string>();
          const recommendations = products.filter((product) => {
            if (
              !requested.has(product.slug) ||
              selected.has(product.slug) ||
              seen.has(product.slug)
            ) {
              return false;
            }
            seen.add(product.slug);
            return true;
          });
          setRelatedProducts(recommendations);
          setRelatedError(false);
          setRelatedBusy(false);
        },
        () => {
          if (
            requestIdRef.current !== selectionRequestId ||
            relatedRequestIdRef.current !== relatedRequestId
          ) {
            return;
          }
          setRelatedError(true);
          setRelatedBusy(false);
        },
      );
    },
    [],
  );

  const loadProducts = useCallback(
    (nextSlugs: readonly string[]) => {
      const normalized = normalizeComparison(nextSlugs);
      const key = selectedKey(normalized);
      const requestId = requestIdRef.current + 1;
      requestIdRef.current = requestId;
      relatedRequestIdRef.current += 1;
      setLoadedKey(normalized.length === 0 ? key : null);
      setHasError(false);
      setBusy(normalized.length > 0);
      setRelatedProducts([]);
      setRelatedError(false);
      setRelatedBusy(false);

      if (normalized.length === 0) {
        setProductsBySlug({});
        return;
      }

      const client = clientRef.current;
      if (client === null) {
        setBusy(false);
        setHasError(true);
        return;
      }

      void client.products(normalized.slice(0, 4)).then(
        (products) => {
          if (requestIdRef.current !== requestId) return;
          const nextProducts: Record<string, PublicProduct> = {};
          for (const product of products) {
            if (normalized.includes(product.slug)) nextProducts[product.slug] = product;
          }
          setProductsBySlug(nextProducts);
          setLoadedKey(key);
          setBusy(false);
          loadRelatedProducts(normalized, nextProducts, requestId);
        },
        () => {
          if (requestIdRef.current !== requestId) return;
          setHasError(true);
          setBusy(false);
          setRelatedBusy(false);
        },
      );
    },
    [loadRelatedProducts],
  );

  useEffect(() => {
    const acquired = acquireCatalogClient({ databaseUrl, category, brands });
    clientRef.current = acquired.client;

    const restoreFromLocation = (): void => {
      const nextSlugs = normalizeComparison(comparisonFromSearch(window.location.search));
      const canonical = comparisonToSearch(nextSlugs);
      if (window.location.search.slice(1) !== canonical) commitUrl(nextSlugs, 'replace');
      selectedRef.current = nextSlugs;
      setSlugs(nextSlugs);
      setPickerTarget(nextSlugs.length < 2 ? 'add' : null);
      loadProducts(nextSlugs);
    };

    window.addEventListener('popstate', restoreFromLocation);
    restoreFromLocation();

    return () => {
      window.removeEventListener('popstate', restoreFromLocation);
      requestIdRef.current += 1;
      relatedRequestIdRef.current += 1;
      clientRef.current = null;
      acquired.release();
    };
  }, [brands, category, databaseUrl, loadProducts]);

  useEffect(() => {
    if (!showLinkFallback) return;
    fallbackInputRef.current?.select();
  }, [showLinkFallback]);

  useEffect(
    () => () => {
      if (copyTimerRef.current !== undefined) window.clearTimeout(copyTimerRef.current);
    },
    [],
  );

  const commitSelection = (nextSlugs: readonly string[], nextPicker: PickerTarget): void => {
    const normalized = normalizeComparison(nextSlugs);
    if (selectedKey(normalized) === selectedKey(selectedRef.current)) return;
    selectedRef.current = normalized;
    setSlugs(normalized);
    setPickerTarget(nextPicker);
    setShowLinkFallback(false);
    setCopyMessage('');
    commitUrl(normalized, 'push');
    loadProducts(normalized);
  };

  const chooseProduct = (slug: string): void => {
    const normalizedSlug = normalizeComparison([slug])[0];
    if (!normalizedSlug) return;

    const current = selectedRef.current;
    if (pickerTarget === 'add') {
      if (current.length >= 4 || current.includes(normalizedSlug)) return;
      const next = normalizeComparison([...current, normalizedSlug]);
      commitSelection(next, next.length < 2 ? 'add' : null);
      return;
    }

    if (typeof pickerTarget !== 'number' || pickerTarget >= current.length) return;
    if (current.some((selected, index) => index !== pickerTarget && selected === normalizedSlug))
      return;
    const next = [...current];
    next[pickerTarget] = normalizedSlug;
    commitSelection(next, null);
  };

  const removeProduct = (slug: string): void => {
    const next = selectedRef.current.filter((selected) => selected !== slug);
    commitSelection(next, next.length < 2 ? 'add' : null);
  };

  const openAddPicker = (): void => {
    if (selectedRef.current.length < 4) setPickerTarget('add');
  };

  const addRelatedProduct = (slug: string): void => {
    const current = selectedRef.current;
    if (current.length >= 4 || current.includes(slug)) return;
    const next = normalizeComparison([...current, slug]);
    commitSelection(next, next.length < 2 ? 'add' : null);
  };

  const retryRelatedProducts = (): void => {
    const current = selectedRef.current;
    const selectedProducts: Record<string, PublicProduct> = {};
    for (const slug of current) {
      const product = productsBySlug[slug];
      if (product) selectedProducts[slug] = product;
    }
    loadRelatedProducts(current, selectedProducts, requestIdRef.current, true);
  };

  const retry = (): void => {
    loadProducts(selectedRef.current);
  };

  const copyLink = async (): Promise<void> => {
    setShowLinkFallback(false);
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopyMessage('Link copied');
      if (copyTimerRef.current !== undefined) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => {
        setCopyMessage('');
      }, 1800);
    } catch {
      setCopyMessage('Copy failed. Select the link below.');
      setShowLinkFallback(true);
    }
  };

  const currentKey = selectedKey(slugs);
  const loadedCurrentSelection = loadedKey === currentKey;
  const title =
    slugs.length < 2
      ? `Add ${productNames} to compare`
      : slugs.length > 2
        ? `Compare ${productNames}`
        : hasError
          ? `Compare ${productNames}`
          : loadedCurrentSelection
            ? `${fullName(productsBySlug[slugs[0] ?? ''])} vs ${fullName(productsBySlug[slugs[1] ?? ''])}`
            : 'Restoring comparison';
  const replacementExcludeSlugs =
    typeof pickerTarget === 'number' ? slugs.filter((_, index) => index !== pickerTarget) : slugs;

  return (
    <section
      aria-busy={busy}
      aria-labelledby="compare-title"
      className="compare-explorer"
      data-comparison={slugs.join(',')}
    >
      <header className="compare-heading">
        <h1 id="compare-title">{title}</h1>
        {slugs.length < 2 && (
          <p className="compare-heading__intro">
            Choose two to four {productNames} to compare specifications.
          </p>
        )}
      </header>

      <div className="compare-toolbar">
        <div className="compare-toolbar__actions">
          <Button disabled={slugs.length >= 4} onClick={openAddPicker}>
            Add a {productName}
          </Button>
          {slugs.length >= 2 && (
            <label className="compare-differences">
              <input
                checked={onlyDifferences}
                onChange={(event) => {
                  setOnlyDifferences(event.currentTarget.checked);
                }}
                type="checkbox"
              />
              <span>Only differences</span>
            </label>
          )}
          <Button
            onClick={() => {
              void copyLink();
            }}
          >
            Copy link
          </Button>
          <span aria-live="polite" className="compare-copy-status" role="status">
            {copyMessage}
          </span>
        </div>
        {showLinkFallback && (
          <input
            aria-label="Comparison link"
            className="compare-link-fallback"
            ref={fallbackInputRef}
            readOnly
            value={typeof window === 'undefined' ? '' : window.location.href}
          />
        )}
        {pickerTarget === 'add' && (
          <div className="compare-picker">
            <ProductPicker
              brands={brands}
              category={category}
              databaseUrl={databaseUrl}
              excludeSlugs={replacementExcludeSlugs}
              label={`Add a ${productName}`}
              onSelect={chooseProduct}
            />
          </div>
        )}
      </div>

      {busy && slugs.length > 0 && (
        <p className="compare-status" role="status">
          Restoring current comparison
        </p>
      )}
      {hasError && (
        <div className="compare-error" role="alert">
          <p>Could not load the selected {productNames}.</p>
          <Button onClick={retry}>Retry</Button>
        </div>
      )}

      {slugs.length > 0 && (
        <CompareTable
          brands={brands}
          category={category}
          databaseUrl={databaseUrl}
          hasError={hasError}
          loadedCurrentSelection={loadedCurrentSelection}
          onRemove={removeProduct}
          onReplace={(index) => {
            setPickerTarget(index);
          }}
          onSelectProduct={chooseProduct}
          onAddRelatedProduct={addRelatedProduct}
          onRetryRelated={retryRelatedProducts}
          relatedBusy={relatedBusy}
          relatedError={relatedError}
          relatedProducts={relatedProducts}
          onlyDifferences={onlyDifferences}
          pickerTarget={typeof pickerTarget === 'number' ? pickerTarget : null}
          productsBySlug={productsBySlug}
          slugs={slugs}
        />
      )}
    </section>
  );
}
