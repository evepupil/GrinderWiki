import type { Promiser } from 'sqlite-wasm-http/sqlite3.js';
import { describe, expect, it, vi } from 'vitest';
import type { BrowserQueryDriver, QueryCase } from './contracts.js';
import {
  createBrowserQueryDriverWithFactory,
  type BrowserQueryDriverFactory,
} from './browser/driver.js';
import type { HttpBackend, SqliteThreadHandle } from './browser/sqlite-factory.js';

type InvokeArgs = Record<string, unknown>;
function invokeCallback(args: InvokeArgs, event: unknown): void {
  const callback = args['callback'];
  if (!isRowCallback(callback)) throw new Error('SQLite row callback was not provided');
  callback(event);
}

function isRowCallback(value: unknown): value is (event: unknown) => void {
  return typeof value === 'function';
}

type FakePromiser = Promiser & { close: ReturnType<typeof vi.fn> };

function makePromiser(
  onInvoke: (operation: string, args: InvokeArgs) => unknown = () => undefined,
): FakePromiser {
  const invoke = vi.fn((operation: string, args: InvokeArgs) =>
    Promise.resolve(onInvoke(operation, args)),
  );
  return Object.assign(invoke, { close: vi.fn() }) as unknown as FakePromiser;
}

function makeBackend() {
  return {
    close: vi.fn(() => Promise.resolve()),
    terminate: vi.fn(),
  } as unknown as HttpBackend & {
    close: ReturnType<typeof vi.fn>;
    terminate: ReturnType<typeof vi.fn>;
  };
}

function makeThread(ready: Promise<Promiser>, terminate = vi.fn()) {
  return { ready, terminate } as SqliteThreadHandle & { terminate: ReturnType<typeof vi.fn> };
}

function makeDriverFactory(
  threads: readonly SqliteThreadHandle[],
  backends: readonly HttpBackend[],
): BrowserQueryDriverFactory {
  let threadIndex = 0;
  let backendIndex = 0;
  return {
    createBackend: vi.fn(() => {
      const backend = backends[backendIndex];
      backendIndex += 1;
      if (!backend) throw new Error('No fake backend available');
      return backend;
    }),
    createThread: vi.fn(() => {
      const thread = threads[threadIndex];
      threadIndex += 1;
      if (!thread) throw new Error('No fake thread available');
      return thread;
    }),
    now: (() => {
      let current = 0;
      return () => ++current;
    })(),
    operationTimeoutMs: 100,
    closeTimeoutMs: 25,
  };
}

const queryCase: QueryCase = {
  name: 'bound value test',
  sql: 'SELECT value FROM sample WHERE value = ?',
  bindings: ["x' OR 1=1 --"],
  selective: true,
};

describe('browser query driver behavior', () => {
  it('rejects a query before open, binds values, and returns EOT columns for an empty result', async () => {
    const backend = makeBackend();
    const db = makePromiser((operation, args) => {
      if (operation !== 'exec') return undefined;
      invokeCallback(args, { row: undefined, columnNames: ['value'] });
      return undefined;
    });
    const thread = makeThread(Promise.resolve(db));
    const driver: BrowserQueryDriver = createBrowserQueryDriverWithFactory(
      makeDriverFactory([thread], [backend]),
    );

    await expect(driver.query(queryCase)).rejects.toThrow(/not ready/i);
    await driver.open('http://127.0.0.1:4173/fixture.sqlite');
    const result = await driver.query(queryCase);

    expect(result.columns).toEqual(['value']);
    expect(result.rows).toEqual([]);
    expect(result.durationMs).toBeGreaterThanOrEqual(0);
    expect(db).toHaveBeenCalledWith('open', {
      filename: 'file:http://127.0.0.1:4173/fixture.sqlite',
      vfs: 'http',
    });
    expect(db).toHaveBeenCalledWith(
      'exec',
      expect.objectContaining({
        sql: queryCase.sql,
        bind: ["x' OR 1=1 --"],
        rowMode: 'array',
      }),
    );
    await driver.close();
  });

  it('returns to idle after an open failure and permits a later session', async () => {
    const failedBackend = makeBackend();
    const normalBackend = makeBackend();
    const failedDb = makePromiser((operation) => {
      if (operation === 'open') throw new Error('invalid database header');
      return undefined;
    });
    const normalDb = makePromiser();
    const failedThread = makeThread(Promise.resolve(failedDb));
    const normalThread = makeThread(Promise.resolve(normalDb));
    const driver = createBrowserQueryDriverWithFactory(
      makeDriverFactory([failedThread, normalThread], [failedBackend, normalBackend]),
    );

    await expect(driver.open('http://127.0.0.1:4173/bad.sqlite')).rejects.toThrow(
      /Unable to open database/i,
    );
    await expect(driver.query(queryCase)).rejects.toThrow(/not ready/i);
    expect(failedBackend.terminate.mock.calls).not.toHaveLength(0);

    await driver.open('http://127.0.0.1:4173/good.sqlite');
    await driver.close();
    expect(normalThread.terminate.mock.calls).not.toHaveLength(0);
  });

  it('returns rows and stable column names from row callbacks', async () => {
    const backend = makeBackend();
    const db = makePromiser((operation, args) => {
      if (operation !== 'exec') return undefined;
      invokeCallback(args, { row: [11, 'manual row'], columnNames: ['id', 'label'] });
      invokeCallback(args, { row: undefined, columnNames: ['id', 'label'] });
      return undefined;
    });
    const driver = createBrowserQueryDriverWithFactory(
      makeDriverFactory([makeThread(Promise.resolve(db))], [backend]),
    );

    await driver.open('file:http://127.0.0.1:4173/fixture.sqlite');
    await expect(driver.query(queryCase)).resolves.toMatchObject({
      columns: ['id', 'label'],
      rows: [[11, 'manual row']],
    });
    await driver.close();
  });

  it('rejects SQL errors and unsafe integer conversion without returning partial rows', async () => {
    const backend = makeBackend();
    let execCount = 0;
    const db = makePromiser((operation, args) => {
      if (operation !== 'exec') return undefined;
      execCount += 1;
      if (execCount === 1) throw new Error('near invalid token');
      invokeCallback(args, { row: [9_007_199_254_740_992n], columnNames: ['value'] });
      invokeCallback(args, { row: undefined, columnNames: ['value'] });
      return undefined;
    });
    const driver = createBrowserQueryDriverWithFactory(
      makeDriverFactory([makeThread(Promise.resolve(db))], [backend]),
    );

    await driver.open('http://127.0.0.1:4173/fixture.sqlite');
    await expect(driver.query(queryCase)).rejects.toThrow(/Query .* failed/i);
    await expect(driver.query(queryCase)).rejects.toThrow(/safe JavaScript integer range/i);
    await driver.close();
  });

  it('rejects a pending query promptly on close and allows the driver to reopen', async () => {
    let releaseQuery: (() => void) | undefined;
    let queryStarted: (() => void) | undefined;
    const pendingQuery = new Promise<void>((resolve) => {
      releaseQuery = resolve;
    });
    const started = new Promise<void>((resolve) => {
      queryStarted = resolve;
    });
    const firstBackend = makeBackend();
    const secondBackend = makeBackend();
    let firstExec = true;
    const firstDb = makePromiser(async (operation) => {
      if (operation === 'exec' && firstExec) {
        firstExec = false;
        queryStarted?.();
        await pendingQuery;
      }
      return undefined;
    });
    const secondDb = makePromiser();
    const firstThread = makeThread(Promise.resolve(firstDb));
    const secondThread = makeThread(Promise.resolve(secondDb));
    const driver = createBrowserQueryDriverWithFactory(
      makeDriverFactory([firstThread, secondThread], [firstBackend, secondBackend]),
    );

    await driver.open('http://127.0.0.1:4173/first.sqlite');
    const pending = driver.query(queryCase);
    await started;
    const closeStarted = Date.now();
    await driver.close();
    expect(Date.now() - closeStarted).toBeLessThan(1000);
    await expect(pending).rejects.toThrow(/closed while an operation was pending/i);
    releaseQuery?.();

    await driver.open('http://127.0.0.1:4173/second.sqlite');
    await driver.close();
    expect(firstThread.terminate.mock.calls).not.toHaveLength(0);
    expect(secondThread.terminate.mock.calls).not.toHaveLength(0);
  });

  it('disposes resources that become ready after close, then opens a fresh session', async () => {
    let resolveLateDb: ((db: Promiser) => void) | undefined;
    const lateReady = new Promise<Promiser>((resolve) => {
      resolveLateDb = resolve;
    });
    const lateDb = makePromiser();
    const lateBackend = makeBackend();
    const normalBackend = makeBackend();
    const normalDb = makePromiser();
    const lateThread = makeThread(lateReady);
    const normalThread = makeThread(Promise.resolve(normalDb));
    const driver = createBrowserQueryDriverWithFactory(
      makeDriverFactory([lateThread, normalThread], [lateBackend, normalBackend]),
    );

    const opening = driver.open('http://127.0.0.1:4173/late.sqlite');
    await driver.close();
    await expect(opening).rejects.toThrow(/closed while an operation was pending/i);
    resolveLateDb?.(lateDb);
    await new Promise((resolve) => setImmediate(resolve));
    expect(lateDb.close.mock.calls).not.toHaveLength(0);
    expect(lateBackend.terminate.mock.calls).not.toHaveLength(0);

    await driver.open('http://127.0.0.1:4173/normal.sqlite');
    await driver.close();
    expect(normalThread.terminate.mock.calls).not.toHaveLength(0);
  });
});
