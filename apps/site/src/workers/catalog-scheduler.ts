export type CatalogOperation = 'catalog' | 'header-search' | 'compare-search' | 'compare-products';

export class SupersededQueryError extends Error {
  constructor() {
    super('Query was superseded by a newer pending query');
    this.name = 'SupersededQueryError';
  }
}

interface ScheduledWork<T> {
  readonly run: () => Promise<T>;
  readonly resolve: (value: T) => void;
  readonly reject: (error: Error) => void;
}

export interface CatalogScheduler {
  schedule<T>(operation: CatalogOperation, run: () => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

export function createCatalogScheduler(): CatalogScheduler {
  const pending = new Map<CatalogOperation, ScheduledWork<unknown>>();
  const fifo: CatalogOperation[] = [];
  let active: Promise<void> | undefined;
  let closed = false;

  function startNext(): void {
    if (closed || active) return;
    const operation = fifo.shift();
    if (!operation) return;
    const work = pending.get(operation);
    pending.delete(operation);
    if (!work) {
      startNext();
      return;
    }

    const running = Promise.resolve()
      .then(work.run)
      .then(
        (value) => {
          work.resolve(value);
        },
        (error: unknown) => {
          work.reject(asError(error));
        },
      );
    const finished = running.then(() => {
      if (active !== finished) return;
      active = undefined;
      startNext();
    });
    active = finished;
  }

  return {
    schedule<T>(operation: CatalogOperation, run: () => Promise<T>): Promise<T> {
      if (closed) return Promise.reject(new Error('Catalog client is closed'));
      return new Promise<T>((resolve, reject) => {
        const existing = pending.get(operation);
        if (existing) existing.reject(new SupersededQueryError());
        else fifo.push(operation);
        pending.set(operation, { run, resolve, reject } as ScheduledWork<unknown>);
        startNext();
      });
    },

    close(): Promise<void> {
      closed = true;
      for (const work of pending.values()) {
        work.reject(new Error('Catalog client was closed before the query ran'));
      }
      pending.clear();
      fifo.length = 0;
      return active ?? Promise.resolve();
    },
  };
}

function asError(error: unknown): Error {
  return error instanceof Error ? error : new Error(String(error), { cause: error });
}
