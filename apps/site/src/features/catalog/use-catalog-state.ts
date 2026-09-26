import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { normalizeQuery } from '@wiki-forge/catalog';
import type {
  CatalogPage,
  CatalogQuery,
  CatalogScenario,
  CategoryDefinition,
  PublicProduct,
} from '@wiki-forge/catalog';
import { SupersededQueryError } from '../../workers/catalog-client';
import { acquireCatalogClient } from '../../workers/shared-catalog-client';
import { catalogLocationFromSearch, catalogLocationToSearch } from './catalog-url';

export type CatalogView = 'table' | 'cards';

const DESKTOP_QUERY = '(min-width: 1024px)';

function subscribeToDesktop(onChange: () => void): () => void {
  if (typeof window === 'undefined')
    return () => {
      return;
    };
  const mediaQuery = window.matchMedia(DESKTOP_QUERY);
  mediaQuery.addEventListener('change', onChange);
  return () => {
    mediaQuery.removeEventListener('change', onChange);
  };
}

function getDesktopSnapshot(): boolean {
  return typeof window !== 'undefined' && window.matchMedia(DESKTOP_QUERY).matches;
}

function getServerDesktopSnapshot(): boolean {
  return false;
}

export interface CatalogState {
  readonly query: CatalogQuery;
  readonly page: CatalogPage;
  readonly busy: boolean;
  readonly error: boolean;
  readonly restoring: boolean;
  readonly desktop: boolean;
  readonly view: CatalogView;
  readonly columns: readonly string[];
  readonly comparedSlugs: readonly string[];
  readonly comparedProducts: readonly PublicProduct[];
  setView: (view: CatalogView) => void;
  setColumns: (columns: readonly string[]) => void;
  setBrands: (brands: readonly string[]) => void;
  setIncludeDiscontinued: (includeDiscontinued: boolean) => void;
  setSearch: (search: string) => void;
  setRange: (
    key: string,
    value: { readonly min?: number; readonly max?: number } | undefined,
  ) => void;
  setSelection: (key: string, values: readonly string[]) => void;
  setFlag: (key: string, value: boolean | undefined) => void;
  setSort: (sortKey: string, direction: 'asc' | 'desc') => void;
  setPageSize: (pageSize: number) => void;
  setPage: (page: number) => void;
  setScenario: (scenario: CatalogScenario) => void;
  removeFilter: (key: string, value?: string) => void;
  setCompared: (product: PublicProduct, checked: boolean) => void;
  removeCompared: (slug: string) => void;
  clearFilters: () => void;
  retry: () => void;
}

export function useCatalogState(options: {
  readonly initialPage: CatalogPage;
  readonly initialQuery: CatalogQuery;
  readonly category: CategoryDefinition;
  readonly databaseUrl: string;
  readonly brands: readonly string[];
  readonly fixedBrand?: string;
}): CatalogState {
  const { initialPage, initialQuery, category, databaseUrl, brands, fixedBrand } = options;
  const initialEffectiveQuery = useMemo(
    () => pinFixedBrand(initialQuery, fixedBrand),
    [fixedBrand, initialQuery],
  );
  const [query, setQuery] = useState(initialEffectiveQuery);
  const [page, setPageResult] = useState(initialPage);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [viewOverride, setViewOverride] = useState<CatalogView | null>(null);
  const [columns, setColumnsState] = useState<string[]>(category.listFields.slice(0, 8));
  const [comparedSlugs, setComparedSlugs] = useState<string[]>([]);
  const [comparedProducts, setComparedProducts] = useState<PublicProduct[]>([]);
  const desktop = useSyncExternalStore(
    subscribeToDesktop,
    getDesktopSnapshot,
    getServerDesktopSnapshot,
  );
  const clientRef = useRef<ReturnType<typeof acquireCatalogClient>['client'] | null>(null);
  const requestIdRef = useRef(0);
  const queryRef = useRef(initialEffectiveQuery);
  const columnsRef = useRef<string[]>(category.listFields.slice(0, 8));
  const comparedRef = useRef<string[]>([]);
  const compareRestoreIdRef = useRef(0);
  const restoringRef = useRef(false);

  const writeLocation = useCallback(
    (nextQuery: CatalogQuery, mode: 'push' | 'replace') => {
      const search = catalogLocationToSearch(
        nextQuery,
        category,
        columnsRef.current,
        comparedRef.current,
      );
      const target = `${window.location.pathname}${search ? `?${search}` : ''}${window.location.hash}`;
      if (mode === 'push') window.history.pushState(window.history.state, '', target);
      else window.history.replaceState(window.history.state, '', target);
    },
    [category],
  );

  const request = useCallback(
    (nextQuery: CatalogQuery) => {
      const client = clientRef.current;
      if (client === null) return;
      const requestId = requestIdRef.current + 1;
      requestIdRef.current = requestId;
      setBusy(true);
      setError(false);
      void client.query(nextQuery).then(
        (nextPage) => {
          if (requestIdRef.current !== requestId) return;
          if (nextPage.page !== nextQuery.page) {
            const correctedQuery = normalizeQuery({ ...nextQuery, page: nextPage.page }, category);
            queryRef.current = correctedQuery;
            setQuery(correctedQuery);
            writeLocation(correctedQuery, 'replace');
          }
          setPageResult(nextPage);
          restoringRef.current = false;
          setRestoring(false);
          setBusy(false);
        },
        (reason: unknown) => {
          if (requestIdRef.current !== requestId || reason instanceof SupersededQueryError) return;
          setError(true);
          setBusy(false);
        },
      );
    },
    [category, writeLocation],
  );

  const restoreComparedProducts = useCallback((slugs: readonly string[]) => {
    const client = clientRef.current;
    const restoreId = compareRestoreIdRef.current + 1;
    compareRestoreIdRef.current = restoreId;
    if (slugs.length === 0 || !client) {
      setComparedProducts([]);
      return;
    }
    void client
      .products(slugs)
      .then((products) => {
        if (compareRestoreIdRef.current !== restoreId) return;
        const bySlug = new Map(products.map((product) => [product.slug, product]));
        setComparedProducts(
          slugs.flatMap((slug) => {
            const product = bySlug.get(slug);
            return product ? [product] : [];
          }),
        );
      })
      .catch(() => {
        if (compareRestoreIdRef.current === restoreId) setComparedProducts([]);
      });
  }, []);

  useEffect(() => {
    const lease = acquireCatalogClient({ databaseUrl, category, brands });
    clientRef.current = lease.client;
    let firstSync = true;
    const syncFromLocation = (): void => {
      const locationState = catalogLocationFromSearch(window.location.search, category);
      const nextQuery = pinFixedBrand(locationState.query, fixedBrand);
      const queryChanged = !sameQuery(queryRef.current, nextQuery);
      const canonicalSearch = catalogLocationToSearch(
        nextQuery,
        category,
        locationState.columns,
        locationState.comparedSlugs,
      );
      if (window.location.search.slice(1) !== canonicalSearch) {
        const target = `${window.location.pathname}${canonicalSearch ? `?${canonicalSearch}` : ''}${window.location.hash}`;
        window.history.replaceState(window.history.state, '', target);
      }
      queryRef.current = nextQuery;
      setQuery(nextQuery);
      columnsRef.current = [...locationState.columns];
      setColumnsState([...locationState.columns]);
      comparedRef.current = [...locationState.comparedSlugs];
      setComparedSlugs([...locationState.comparedSlugs]);
      restoreComparedProducts(locationState.comparedSlugs);
      if (queryChanged || (firstSync && restoringRef.current)) request(nextQuery);
      firstSync = false;
      if (!sameQuery(initialEffectiveQuery, nextQuery)) {
        restoringRef.current = true;
        setRestoring(true);
      }
    };
    const syncInitial = (): void => {
      const locationState = catalogLocationFromSearch(window.location.search, category);
      const sameInitial = sameQuery(
        initialEffectiveQuery,
        pinFixedBrand(locationState.query, fixedBrand),
      );
      if (!sameInitial) {
        restoringRef.current = true;
        setRestoring(true);
      }
      syncFromLocation();
      if (sameInitial && locationState.comparedSlugs.length === 0) {
        restoringRef.current = false;
        setRestoring(false);
      }
    };
    window.addEventListener('popstate', syncFromLocation);
    syncInitial();
    return () => {
      window.removeEventListener('popstate', syncFromLocation);
      requestIdRef.current += 1;
      compareRestoreIdRef.current += 1;
      clientRef.current = null;
      lease.release();
    };
  }, [
    brands,
    category,
    databaseUrl,
    fixedBrand,
    initialEffectiveQuery,
    request,
    restoreComparedProducts,
  ]);

  useEffect(() => {
    const locationState = catalogLocationFromSearch(window.location.search, category);
    if (sameQuery(query, locationState.query)) {
      document.documentElement.removeAttribute('data-catalog-query-pending');
    }
  }, [category, query, restoring]);

  const updateQuery = useCallback(
    (update: (current: CatalogQuery) => CatalogQuery) => {
      const nextQuery = normalizeQuery(
        pinFixedBrand(update(queryRef.current), fixedBrand),
        category,
      );
      if (sameQuery(queryRef.current, nextQuery)) return;
      queryRef.current = nextQuery;
      setQuery(nextQuery);
      writeLocation(nextQuery, 'push');
      request(nextQuery);
    },
    [category, fixedBrand, request, writeLocation],
  );

  const setView = useCallback((nextView: CatalogView) => {
    setViewOverride(nextView);
  }, []);
  const setColumns = useCallback(
    (nextColumns: readonly string[]) => {
      const valid = [
        ...new Set(
          nextColumns.filter((key) =>
            category.parameters.some((parameter) => parameter.key === key),
          ),
        ),
      ].slice(0, 8);
      columnsRef.current = valid;
      setColumnsState(valid);
      writeLocation(queryRef.current, 'push');
    },
    [category, writeLocation],
  );
  const setBrands = useCallback(
    (nextBrands: readonly string[]) => {
      updateQuery((current) => ({ ...current, brands: [...nextBrands], page: 1 }));
    },
    [updateQuery],
  );
  const setIncludeDiscontinued = useCallback(
    (includeDiscontinued: boolean) => {
      updateQuery((current) => ({ ...current, includeDiscontinued, page: 1 }));
    },
    [updateQuery],
  );
  const setSearch = useCallback(
    (search: string) => {
      updateQuery((current) => ({ ...current, search, page: 1 }));
    },
    [updateQuery],
  );
  const setRange = useCallback(
    (key: string, value: { readonly min?: number; readonly max?: number } | undefined) => {
      updateQuery((current) => {
        const ranges =
          value && (value.min !== undefined || value.max !== undefined)
            ? { ...current.ranges, [key]: value }
            : Object.fromEntries(
                Object.entries(current.ranges ?? {}).filter(([rangeKey]) => rangeKey !== key),
              );
        return { ...current, ranges, page: 1 };
      });
    },
    [updateQuery],
  );
  const setSelection = useCallback(
    (key: string, values: readonly string[]) => {
      updateQuery((current) => {
        const selections =
          values.length > 0
            ? { ...current.selections, [key]: [...values] }
            : Object.fromEntries(
                Object.entries(current.selections ?? {}).filter(
                  ([selectionKey]) => selectionKey !== key,
                ),
              );
        return { ...current, selections, page: 1 };
      });
    },
    [updateQuery],
  );
  const setFlag = useCallback(
    (key: string, value: boolean | undefined) => {
      updateQuery((current) => {
        const flags =
          value === undefined
            ? Object.fromEntries(
                Object.entries(current.flags ?? {}).filter(([flagKey]) => flagKey !== key),
              )
            : { ...current.flags, [key]: value };
        return { ...current, flags, page: 1 };
      });
    },
    [updateQuery],
  );
  const setSort = useCallback(
    (sortKey: string, direction: 'asc' | 'desc') => {
      updateQuery((current) => ({ ...current, sortKey, direction, page: 1 }));
    },
    [updateQuery],
  );
  const setPageSize = useCallback(
    (pageSize: number) => {
      updateQuery((current) => ({ ...current, pageSize, page: 1 }));
    },
    [updateQuery],
  );
  const setCurrentPage = useCallback(
    (nextPage: number) => {
      updateQuery((current) => ({ ...current, page: nextPage }));
    },
    [updateQuery],
  );
  const setScenario = useCallback(
    (scenario: CatalogScenario) => {
      updateQuery((current) => ({ ...current, ...scenario.query, page: 1 }));
    },
    [updateQuery],
  );
  const removeFilter = useCallback(
    (key: string, value?: string) => {
      updateQuery((current) => {
        if (key === 'brand')
          return { ...current, brands: current.brands.filter((brand) => brand !== value), page: 1 };
        if (key === 'archived') return { ...current, includeDiscontinued: false, page: 1 };
        if (key === 'search') return { ...current, search: '', page: 1 };
        if (key.startsWith('range:')) {
          const ranges = Object.fromEntries(
            Object.entries(current.ranges ?? {}).filter(([rangeKey]) => rangeKey !== key.slice(6)),
          );
          return { ...current, ranges, page: 1 };
        }
        if (key.startsWith('selection:')) {
          const parameterKey = key.slice(10);
          const next = (current.selections?.[parameterKey] ?? []).filter(
            (option) => option !== value,
          );
          const selections = Object.fromEntries(
            Object.entries(current.selections ?? {}).filter(
              ([selectionKey]) => selectionKey !== parameterKey,
            ),
          );
          if (next.length > 0) selections[parameterKey] = next;
          return { ...current, selections, page: 1 };
        }
        if (key.startsWith('flag:')) {
          const flags = Object.fromEntries(
            Object.entries(current.flags ?? {}).filter(([flagKey]) => flagKey !== key.slice(5)),
          );
          return { ...current, flags, page: 1 };
        }
        return current;
      });
    },
    [updateQuery],
  );
  const setCompared = useCallback(
    (product: PublicProduct, checked: boolean) => {
      const next = checked
        ? comparedRef.current.includes(product.slug) || comparedRef.current.length >= 4
          ? comparedRef.current
          : [...comparedRef.current, product.slug]
        : comparedRef.current.filter((slug) => slug !== product.slug);
      comparedRef.current = next;
      setComparedSlugs(next);
      setComparedProducts((current) => {
        const bySlug = new Map(current.map((item) => [item.slug, item]));
        if (checked) bySlug.set(product.slug, product);
        else bySlug.delete(product.slug);
        return next.flatMap((slug) => {
          const found = bySlug.get(slug);
          return found ? [found] : [];
        });
      });
      writeLocation(queryRef.current, 'push');
    },
    [writeLocation],
  );
  const removeCompared = useCallback(
    (slug: string) => {
      const next = comparedRef.current.filter((item) => item !== slug);
      comparedRef.current = next;
      setComparedSlugs(next);
      setComparedProducts((current) => current.filter((product) => product.slug !== slug));
      writeLocation(queryRef.current, 'push');
    },
    [writeLocation],
  );
  const clearFilters = useCallback(() => {
    updateQuery((current) => ({
      ...current,
      brands: fixedBrand === undefined ? [] : [fixedBrand],
      includeDiscontinued: false,
      search: '',
      ranges: {},
      selections: {},
      flags: {},
      page: 1,
    }));
  }, [fixedBrand, updateQuery]);
  const retry = useCallback(() => {
    request(queryRef.current);
  }, [request]);
  const view = viewOverride ?? (desktop ? 'table' : 'cards');

  return {
    query,
    page,
    busy,
    error,
    restoring,
    desktop,
    view,
    columns,
    comparedSlugs,
    comparedProducts,
    setView,
    setColumns,
    setBrands,
    setIncludeDiscontinued,
    setSearch,
    setRange,
    setSelection,
    setFlag,
    setSort,
    setPageSize,
    setPage: setCurrentPage,
    setScenario,
    removeFilter,
    setCompared,
    removeCompared,
    clearFilters,
    retry,
  };
}

function pinFixedBrand(query: CatalogQuery, fixedBrand: string | undefined): CatalogQuery {
  return fixedBrand === undefined ? query : { ...query, brands: [fixedBrand] };
}

function sameQuery(left: CatalogQuery, right: CatalogQuery): boolean {
  const keys: (keyof CatalogQuery)[] = [
    'brands',
    'includeDiscontinued',
    'sortKey',
    'direction',
    'page',
    'pageSize',
    'search',
    'ranges',
    'selections',
    'flags',
  ];
  return keys.every((key) => JSON.stringify(left[key]) === JSON.stringify(right[key]));
}
