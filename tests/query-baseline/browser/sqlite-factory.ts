import { createHttpBackend, createSQLiteThread } from 'sqlite-wasm-http';
import type { VFSHTTP } from 'sqlite-wasm-http';
import type { Promiser } from 'sqlite-wasm-http/sqlite3.js';

export const HTTP_BACKEND_OPTIONS = {
  backendType: 'sync',
  cacheSize: 4096,
  maxPageSize: 4096,
  timeout: 15_000,
} as const satisfies VFSHTTP.Options;

export type HttpBackend = VFSHTTP.Backend;

export interface SqliteThreadHandle {
  readonly ready: Promise<Promiser>;
  terminate(): void;
}

export function createHttpBackendForBrowser(
  options: VFSHTTP.Options = HTTP_BACKEND_OPTIONS,
): HttpBackend {
  return createHttpBackend(options);
}

export function createTrackedSqliteThread(backend: HttpBackend): SqliteThreadHandle {
  const NativeWorker = globalThis.Worker;
  if (typeof NativeWorker !== 'function') {
    throw new Error('Browser Worker API is unavailable');
  }

  let sqliteWorker: Worker | undefined;
  let terminated = false;
  let releasedPromiser: Promiser | undefined;
  let rejectWorkerFailure: (reason: Error) => void = () => undefined;

  const workerFailure = new Promise<never>((_, reject) => {
    rejectWorkerFailure = reject;
  });
  const originalWorker = globalThis.Worker;
  const TrackedWorker = class extends NativeWorker {
    constructor(scriptURL: string | URL, options?: WorkerOptions) {
      super(scriptURL, options);
      // eslint-disable-next-line @typescript-eslint/no-this-alias -- retain the Worker for bounded shutdown
      sqliteWorker = this;
      this.addEventListener('error', (event: ErrorEvent) => {
        const message = event.message || 'SQLite worker failed to initialize';
        const error = new Error(message);
        rejectWorkerFailure(error);
      });
      this.addEventListener('messageerror', () => {
        const error = new Error('SQLite worker returned an unreadable message');
        rejectWorkerFailure(error);
      });
    }
  };

  let initialization: Promise<Promiser>;
  try {
    globalThis.Worker = TrackedWorker;
    initialization = createSQLiteThread({ http: backend });
  } finally {
    globalThis.Worker = originalWorker;
  }

  const releasePromiser = (promiser: Promiser): void => {
    if (releasedPromiser === promiser) return;
    releasedPromiser = promiser;
    try {
      promiser.close();
    } catch {
      // A terminated worker is already being discarded.
    }
  };
  void initialization.then(
    (promiser) => {
      if (terminated) releasePromiser(promiser);
    },
    () => undefined,
  );

  const initialized = Promise.race([initialization, workerFailure]);
  const ready = initialized.then((promiser) => {
    if (terminated) {
      releasePromiser(promiser);
      throw new Error('SQLite worker was terminated before initialization completed');
    }
    return promiser;
  });

  return {
    ready,
    terminate() {
      if (terminated) return;
      terminated = true;
      const error = new Error('SQLite worker was terminated');
      rejectWorkerFailure(error);
      sqliteWorker?.terminate();
    },
  };
}
