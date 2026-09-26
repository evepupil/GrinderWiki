import type { CatalogClient, CatalogClientOptions } from './catalog-client.js';
import { createCatalogClient, resolveCatalogDatabaseUrl } from './catalog-client.js';

export type SharedCatalogClientOptions = CatalogClientOptions;

export interface CatalogClientLease {
  readonly client: CatalogClient;
  readonly release: () => void;
}

interface RegistryEntry {
  readonly client: CatalogClient;
  references: number;
}

const clientsByDatabaseUrl = new Map<string, RegistryEntry>();

export function acquireCatalogClient(options: SharedCatalogClientOptions): CatalogClientLease {
  if (typeof window === 'undefined') {
    throw new Error('Shared catalog clients are only available in a browser');
  }
  const key = resolveCatalogDatabaseUrl(options.databaseUrl);
  let entry = clientsByDatabaseUrl.get(key);
  if (!entry) {
    entry = {
      client: createCatalogClient({ ...options, databaseUrl: key }),
      references: 0,
    };
    clientsByDatabaseUrl.set(key, entry);
  }
  entry.references += 1;

  let released = false;
  const leasedEntry = entry;
  return {
    client: leasedEntry.client,
    release() {
      if (released) return;
      released = true;
      leasedEntry.references -= 1;
      if (leasedEntry.references !== 0) return;
      if (clientsByDatabaseUrl.get(key) === leasedEntry) clientsByDatabaseUrl.delete(key);
      void leasedEntry.client.close().catch(() => undefined);
    },
  };
}
