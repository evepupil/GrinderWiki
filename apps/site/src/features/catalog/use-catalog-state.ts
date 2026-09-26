import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { normalizeQuery, queryFromSearch, queryToSearch } from '@wiki-forge/catalog';
import type { CatalogPage, CatalogQuery, CategoryDefinition } from '@wiki-forge/catalog';
import { createCatalogClient, SupersededQueryError } from '../../workers/catalog-client';

export type CatalogView = 'table' | 'cards';

const DESKTOP_QUERY = '(min-width: 1024px)';

function subscribeToDesktop(onChange: () => void): () => void {
  if (typeof window === 'undefined') return () => undefined;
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

function sameQuery(left: CatalogQuery, right: CatalogQuery): boolean {
  return queryToSearch(left) === queryToSearch(right);
}

function writeLocation(query: CatalogQuery, mode: 'push' | 'replace'): void {
  const search = queryToSearch(query);
  const target = `${window.location.pathname}${search ? `?${search}` : ''}${window.location.hash}`;
  if (mode === 'push') {
    window.history.pushState(window.history.state, '', target);
  } else {
    window.history.replaceState(window.history.state, '', target);
  }
}

export interface CatalogState {
  readonly query: CatalogQuery;
  readonly page: CatalogPage;
  readonly busy: boolean;
  readonly error: boolean;
  readonly restoring: boolean;
  readonly desktop: boolean;
  readonly view: CatalogView;
  setView: (view: CatalogView) => void;
  setBrands: (brands: readonly string[]) => void;
  setIncludeDiscontinued: (includeDiscontinued: boolean) => void;
  setSort: (sortKey: string, direction: 'asc' | 'desc') => void;
  setPageSize: (pageSize: number) => void;
  setPage: (page: number) => void;
  clearFilters: () => void;
  retry: () => void;
}

export function useCatalogState(options: {
  readonly initialPage: CatalogPage;
  readonly initialQuery: CatalogQuery;
  readonly category: CategoryDefinition;
  readonly databaseUrl: string;
}): CatalogState {
  const { initialPage, initialQuery, category, databaseUrl } = options;
  const [query, setQuery] = useState(initialQuery);
  const [page, setPageResult] = useState(initialPage);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [viewOverride, setViewOverride] = useState<CatalogView | null>(null);
  const desktop = useSyncExternalStore(
    subscribeToDesktop,
    getDesktopSnapshot,
    getServerDesktopSnapshot,
  );
  const clientRef = useRef<ReturnType<typeof createCatalogClient> | null>(null);
  const requestIdRef = useRef(0);
  const queryRef = useRef(initialQuery);
  const initialLocationSyncRef = useRef(false);
  const restoringRef = useRef(false);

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
    [category],
  );

  useEffect(() => {
    const client = createCatalogClient({ databaseUrl, category });
    clientRef.current = client;

    let firstSyncInEffect = true;
    const syncFromLocation = (): void => {
      const isFirstSyncInEffect = firstSyncInEffect;
      firstSyncInEffect = false;
      const nextQuery = normalizeQuery(queryFromSearch(window.location.search, category), category);
      const canonicalSearch = queryToSearch(nextQuery);
      if (window.location.search.slice(1) !== canonicalSearch) {
        writeLocation(nextQuery, 'replace');
      }
      const isInitialSync = !initialLocationSyncRef.current;
      initialLocationSyncRef.current = true;
      if (isInitialSync && !sameQuery(initialQuery, nextQuery)) {
        restoringRef.current = true;
        setRestoring(true);
      }
      if (sameQuery(queryRef.current, nextQuery)) {
        if (isFirstSyncInEffect && restoringRef.current) request(nextQuery);
        return;
      }
      queryRef.current = nextQuery;
      setQuery(nextQuery);
      request(nextQuery);
    };

    window.addEventListener('popstate', syncFromLocation);
    syncFromLocation();

    return () => {
      window.removeEventListener('popstate', syncFromLocation);
      requestIdRef.current += 1;
      clientRef.current = null;
      void client.close();
    };
  }, [category, databaseUrl, request]);

  useEffect(() => {
    const requestedQuery = queryFromSearch(window.location.search, category);
    if (sameQuery(query, requestedQuery)) {
      document.documentElement.removeAttribute('data-catalog-query-pending');
    }
  }, [category, query, restoring]);

  const updateQuery = useCallback(
    (update: (current: CatalogQuery) => CatalogQuery) => {
      const nextQuery = normalizeQuery(update(queryRef.current), category);
      if (sameQuery(queryRef.current, nextQuery)) return;
      queryRef.current = nextQuery;
      setQuery(nextQuery);
      writeLocation(nextQuery, 'push');
      request(nextQuery);
    },
    [category, request],
  );

  const setView = useCallback((nextView: CatalogView) => {
    setViewOverride(nextView);
  }, []);
  const setBrands = useCallback(
    (brands: readonly string[]) => {
      updateQuery((current) => ({ ...current, brands: [...brands], page: 1 }));
    },
    [updateQuery],
  );
  const setIncludeDiscontinued = useCallback(
    (includeDiscontinued: boolean) => {
      updateQuery((current) => ({ ...current, includeDiscontinued, page: 1 }));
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
  const clearFilters = useCallback(() => {
    updateQuery((current) => ({
      ...current,
      brands: [],
      includeDiscontinued: false,
      page: 1,
    }));
  }, [updateQuery]);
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
    setView,
    setBrands,
    setIncludeDiscontinued,
    setSort,
    setPageSize,
    setPage: setCurrentPage,
    clearFilters,
    retry,
  };
}
