import { useCallback, useEffect, useRef, useState } from 'react';
import type { CategoryDefinition, SearchSuggestion } from '@wiki-forge/catalog';
import { acquireCatalogClient } from '../../workers/shared-catalog-client';

type SuggestScope = 'header-search' | 'compare-search';

function releaseQuietly(release: () => unknown): void {
  const result = release();
  if (result instanceof Promise) void result.catch(() => undefined);
}

interface UseSearchSuggestionsOptions {
  readonly databaseUrl: string;
  readonly category: CategoryDefinition;
  readonly brands: readonly string[];
  readonly scope: SuggestScope;
  readonly enabled: boolean;
  readonly minLength?: number;
}

type SuggestionState =
  | {
      readonly status: 'idle' | 'loading' | 'error';
      readonly suggestions: readonly SearchSuggestion[];
    }
  | { readonly status: 'ready'; readonly suggestions: readonly SearchSuggestion[] };

export function useSearchSuggestions({
  databaseUrl,
  category,
  brands,
  scope,
  enabled,
  minLength = 0,
}: UseSearchSuggestionsOptions) {
  const [query, setQueryState] = useState('');
  const [client, setClient] =
    useState<Awaited<ReturnType<typeof acquireCatalogClient>>['client']>();
  const [clientError, setClientError] = useState(false);
  const [state, setState] = useState<SuggestionState>({ status: 'idle', suggestions: [] });
  const requestVersion = useRef(0);

  const setQuery = useCallback((value: string) => {
    requestVersion.current += 1;
    setQueryState(value);
  }, []);

  useEffect(() => {
    let disposed = false;
    let release: (() => unknown) | undefined;

    void Promise.resolve(acquireCatalogClient({ databaseUrl, category, brands }))
      .then((lease) => {
        if (disposed) {
          releaseQuietly(lease.release);
          return;
        }
        release = lease.release;
        setClient(lease.client);
      })
      .catch(() => {
        if (!disposed) setClientError(true);
      });

    return () => {
      disposed = true;
      if (release) releaseQuietly(release);
    };
  }, [brands, category, databaseUrl]);

  useEffect(() => {
    const version = ++requestVersion.current;
    const text = query.trim();

    if (!enabled || text.length < minLength) {
      setState({ status: 'idle', suggestions: [] });
      return;
    }
    if (clientError) {
      setState({ status: 'error', suggestions: [] });
      return;
    }
    if (!client) {
      setState({ status: 'loading', suggestions: [] });
      return;
    }

    setState({ status: 'loading', suggestions: [] });
    const timer = window.setTimeout(() => {
      void client.suggest(text, scope).then(
        (suggestions) => {
          if (version !== requestVersion.current) return;
          setState({ status: 'ready', suggestions: suggestions.slice(0, 8) });
        },
        () => {
          if (version !== requestVersion.current) return;
          setState({ status: 'error', suggestions: [] });
        },
      );
    }, 250);

    return () => {
      window.clearTimeout(timer);
      requestVersion.current += 1;
    };
  }, [client, clientError, enabled, minLength, query, scope]);

  return { query, setQuery, ...state };
}
