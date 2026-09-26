import {
  createHttpBackendForBrowser,
  createTrackedSqliteThread,
  HTTP_BACKEND_OPTIONS,
} from './sqlite-factory.js';
import type { HttpBackend, SqliteThreadHandle } from './sqlite-factory.js';
import type { BrowserQueryDriver, QueryResult, QueryStatement, SqlValue } from './types.js';
import type { VFSHTTP } from 'sqlite-wasm-http';
import type { Promiser, ResultArray, SQLValue } from 'sqlite-wasm-http/sqlite3.js';

const DEFAULT_CLOSE_TIMEOUT_MS = 1_000;

type Phase = 'idle' | 'opening' | 'ready' | 'closing';

export interface BrowserQueryDriverFactory {
  createBackend(options: VFSHTTP.Options): HttpBackend;
  createThread(backend: HttpBackend): SqliteThreadHandle;
  now(): number;
  operationTimeoutMs: number;
  closeTimeoutMs: number;
}

interface Session {
  readonly backend: HttpBackend;
  readonly thread: SqliteThreadHandle;
  db: Promiser | undefined;
  opened: boolean;
}

type TimedResult<T> =
  | { readonly status: 'fulfilled'; readonly value: T }
  | { readonly status: 'rejected'; readonly error: unknown }
  | { readonly status: 'timeout' };

const defaultFactory: BrowserQueryDriverFactory = {
  createBackend: createHttpBackendForBrowser,
  createThread: createTrackedSqliteThread,
  now: () => performance.now(),
  operationTimeoutMs: HTTP_BACKEND_OPTIONS.timeout,
  closeTimeoutMs: DEFAULT_CLOSE_TIMEOUT_MS,
};

export function createBrowserQueryDriver(): BrowserQueryDriver {
  return createBrowserQueryDriverWithFactory(defaultFactory);
}

export function createBrowserQueryDriverWithFactory(
  factory: BrowserQueryDriverFactory,
): BrowserQueryDriver {
  let phase: Phase = 'idle';
  let session: Session | undefined;
  let closePromise: Promise<void> | undefined;
  const pendingCalls = new Set<(error: Error) => void>();

  function runPending<T>(operation: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      let settled = false;
      const finish = (): void => {
        settled = true;
        pendingCalls.delete(rejectPending);
      };
      const resolvePending = (value: T): void => {
        if (settled) return;
        finish();
        resolve(value);
      };
      const rejectPending = (error: Error): void => {
        if (settled) return;
        finish();
        reject(error);
      };

      pendingCalls.add(rejectPending);
      try {
        void operation().then(resolvePending, (error: unknown) => {
          rejectPending(asError(error));
        });
      } catch (error) {
        rejectPending(asError(error));
      }
    });
  }

  function rejectPendingCalls(message: string): void {
    const error = new Error(message);
    for (const reject of pendingCalls) reject(error);
  }

  function forceDispose(target: Session): void {
    try {
      target.db?.close();
    } catch {
      // Worker termination below is the authoritative fallback.
    }
    try {
      target.thread.terminate();
    } catch {
      // Continue releasing the backend even if Worker termination fails.
    }
    try {
      target.backend.terminate();
    } catch {
      // Disposal is best-effort after the caller has already been rejected.
    }
  }

  async function closeOpenedSession(target: Session): Promise<void> {
    const db = target.db;
    if (!db || !target.opened) {
      forceDispose(target);
      return;
    }

    let closeRequest: Promise<unknown>;
    try {
      closeRequest = db('close', {});
    } catch {
      forceDispose(target);
      return;
    }

    const dbResult = await settleWithin(closeRequest, factory.closeTimeoutMs);
    if (dbResult.status !== 'fulfilled') {
      forceDispose(target);
      return;
    }

    target.opened = false;
    try {
      db.close();
      target.thread.terminate();
    } catch {
      forceDispose(target);
      return;
    }

    let backendClose: Promise<void>;
    try {
      backendClose = target.backend.close();
    } catch {
      target.backend.terminate();
      return;
    }
    const backendResult = await settleWithin(backendClose, factory.closeTimeoutMs);
    if (backendResult.status !== 'fulfilled') target.backend.terminate();
  }

  function isCurrentOpening(target: Session): boolean {
    return phase === 'opening' && session === target;
  }

  return {
    open(databaseUrl) {
      if (phase !== 'idle') {
        return Promise.reject(new Error(`Cannot open a database while driver is ${phase}`));
      }

      let filename: string;
      try {
        filename = toVfsFilename(databaseUrl);
      } catch (error) {
        return Promise.reject(asError(error));
      }

      let backend: HttpBackend | undefined;
      let thread: SqliteThreadHandle;
      try {
        backend = factory.createBackend(HTTP_BACKEND_OPTIONS);
        thread = factory.createThread(backend);
      } catch (error) {
        backend?.terminate();
        return Promise.reject(
          new Error(`Unable to initialize SQLite: ${errorMessage(error)}`, { cause: error }),
        );
      }

      const current: Session = { backend, thread, db: undefined, opened: false };
      session = current;
      phase = 'opening';

      return runPending(async () => {
        const opening = (async () => {
          try {
            const db = await thread.ready;
            if (!isCurrentOpening(current)) {
              db.close();
              thread.terminate();
              backend.terminate();
              throw new Error('Database open was cancelled');
            }

            current.db = db;
            await db('open', { filename, vfs: 'http' });
            if (!isCurrentOpening(current)) {
              db.close();
              thread.terminate();
              backend.terminate();
              throw new Error('Database open was cancelled');
            }

            current.opened = true;
            phase = 'ready';
          } catch (error) {
            if (session === current) {
              session = undefined;
              phase = 'idle';
              forceDispose(current);
            }
            throw new Error(`Unable to open database: ${errorMessage(error)}`, { cause: error });
          }
        })();

        return withOperationTimeout(
          opening,
          factory.operationTimeoutMs,
          () => {
            if (session === current) {
              session = undefined;
              phase = 'idle';
              forceDispose(current);
            }
          },
          `Database open timed out after ${factory.operationTimeoutMs.toString()}ms`,
        );
      });
    },

    query(queryCase: QueryStatement): Promise<QueryResult> {
      const current = session;
      if (phase !== 'ready' || !current?.db) {
        return Promise.reject(new Error(`Database is not ready (driver is ${phase})`));
      }

      const db = current.db;
      return runPending(async () => {
        const querying = (async () => {
          const rows: SqlValue[][] = [];
          const queryState: { columns: string[] | undefined; endOfTransmissionSeen: boolean } = {
            columns: undefined,
            endOfTransmissionSeen: false,
          };
          let conversionError: Error | undefined;
          const startedAt = factory.now();

          const onRow = (event: ResultArray): void => {
            if (event.row === undefined) {
              queryState.endOfTransmissionSeen = true;
              queryState.columns = [...event.columnNames];
              return;
            }

            queryState.columns ??= [...event.columnNames];
            if (conversionError) return;
            try {
              rows.push(event.row.map(toContractValue));
            } catch (error) {
              conversionError = asError(error);
            }
          };

          try {
            await db('exec', {
              sql: queryCase.sql,
              bind: [...queryCase.bindings],
              rowMode: 'array',
              callback: onRow,
            });
          } catch (error) {
            throw new Error(`Query "${queryCase.name}" failed: ${errorMessage(error)}`, {
              cause: error,
            });
          }

          if (conversionError) {
            throw new Error(
              `Query "${queryCase.name}" returned an unsupported value: ${conversionError.message}`,
              {
                cause: conversionError,
              },
            );
          }
          if (!queryState.endOfTransmissionSeen) {
            throw new Error(
              `Query "${queryCase.name}" completed without an end-of-transmission marker`,
            );
          }

          return {
            columns: queryState.columns ?? [],
            rows,
            durationMs: Math.max(0, factory.now() - startedAt),
          };
        })();

        return withOperationTimeout(
          querying,
          factory.operationTimeoutMs,
          () => {
            if (session === current) {
              session = undefined;
              phase = 'idle';
              forceDispose(current);
            }
          },
          `Query "${queryCase.name}" timed out after ${factory.operationTimeoutMs.toString()}ms`,
        );
      });
    },

    close() {
      if (closePromise) return closePromise;
      const current = session;
      if (!current) {
        phase = 'idle';
        return Promise.resolve();
      }

      session = undefined;
      phase = 'closing';
      rejectPendingCalls('Driver closed while an operation was pending');

      if (!current.opened || !current.db) {
        forceDispose(current);
        phase = 'idle';
        return Promise.resolve();
      }

      const closing = Promise.resolve()
        .then(() => closeOpenedSession(current))
        .finally(() => {
          if (phase === 'closing') phase = 'idle';
          closePromise = undefined;
        });
      closePromise = closing;
      return closing;
    },
  };
}

function toVfsFilename(databaseUrl: string): string {
  const withoutFilePrefix = databaseUrl.replace(/^file:/i, '');
  const baseUrl = typeof window === 'undefined' ? 'http://localhost/' : window.location.href;
  const url = new URL(withoutFilePrefix, baseUrl);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new Error(`HTTP VFS requires an http(s) URL, received ${url.protocol}`);
  }
  if (url.hash) throw new Error('Database URL must not contain a fragment');
  return `file:${url.href}`;
}

function toContractValue(value: SQLValue): SqlValue {
  if (value === null || typeof value === 'string' || typeof value === 'number') return value;
  if (typeof value === 'bigint') {
    const converted = Number(value);
    if (!Number.isSafeInteger(converted)) {
      throw new Error(
        `SQLite integer ${value.toString()} is outside the safe JavaScript integer range`,
      );
    }
    return converted;
  }
  if (typeof value === 'boolean') return value ? 1 : 0;
  throw new Error('SQLite returned a BLOB, which the shared query contract cannot represent');
}

function asError(error: unknown): Error {
  return error instanceof Error ? error : new Error(errorMessage(error), { cause: error });
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'string') return error;
  return String(error);
}

function withOperationTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  onTimeout: () => void,
  message: string,
): Promise<T> {
  return new Promise((resolve, reject) => {
    let settled = false;
    const timer = globalThis.setTimeout(
      () => {
        if (settled) return;
        settled = true;
        onTimeout();
        reject(new Error(message));
      },
      Math.max(1, timeoutMs),
    );

    void promise.then(
      (value) => {
        if (settled) return;
        settled = true;
        globalThis.clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        if (settled) return;
        settled = true;
        globalThis.clearTimeout(timer);
        reject(asError(error));
      },
    );
  });
}

function settleWithin<T>(promise: Promise<T>, timeoutMs: number): Promise<TimedResult<T>> {
  return new Promise((resolve) => {
    const timer = globalThis.setTimeout(
      () => {
        resolve({ status: 'timeout' });
      },
      Math.max(1, timeoutMs),
    );
    void promise.then(
      (value) => {
        globalThis.clearTimeout(timer);
        resolve({ status: 'fulfilled', value });
      },
      (error: unknown) => {
        globalThis.clearTimeout(timer);
        resolve({ status: 'rejected', error });
      },
    );
  });
}
