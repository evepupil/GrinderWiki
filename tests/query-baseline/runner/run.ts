import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { chromium, webkit, type Browser, type BrowserContext, type Page } from '@playwright/test';
import type {
  QueryCase,
  QueryResult,
  TestFileServer,
  TestFileServerOptions,
  TransferSample,
} from '../contracts.js';
import { ProcessTreeSampler, type MemoryReport } from './process-memory.js';
import type {
  BaselineReport,
  BrowserQueryCaseReport,
  BrowserRunReport,
  CloseFaultInjectionReport,
  ContinuousQueriesReport,
  ContinuousQuerySample,
  FailureRecord,
  PendingCallOutcome,
  ReportJson,
  TransferMetrics,
} from './report-types.js';
import {
  startAssetServer,
  startHangingRangeServer,
  type AssetServer,
  type HangingRangeServer,
} from './test-servers.js';

const EDGE_EXECUTABLE = String.raw`C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe`;
const REPORT_PATH = resolve(process.cwd(), 'artifacts/query-baseline/report.json');
const FIXTURE_PATH = resolve(process.cwd(), 'artifacts/query-baseline/m0-synthetic-fixture.sqlite');
const BROWSER_OUTPUT = resolve(process.cwd(), 'artifacts/query-baseline/browser');
const OPERATION_TIMEOUT_MS = 30_000;
const CLOSE_TIMEOUT_MS = 4_000;

type BrowserEngine = 'edge' | 'webkit';
type StartTestFileServer = (options: TestFileServerOptions) => Promise<TestFileServer>;

interface ViewportConfiguration {
  readonly name: string;
  readonly mode: 'desktop' | 'viewport-size-emulation' | 'viewport-and-touch-emulation';
  readonly realDevice: false;
  readonly contextOptions: {
    readonly viewport: { readonly width: number; readonly height: number };
    readonly deviceScaleFactor: number;
    readonly isMobile?: boolean;
    readonly hasTouch?: boolean;
  };
}

const desktop: ViewportConfiguration = {
  name: 'desktop-1440x900',
  mode: 'desktop',
  realDevice: false,
  contextOptions: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
};
const edgeMobile: ViewportConfiguration = {
  name: 'mobile-390x844',
  mode: 'viewport-size-emulation',
  realDevice: false,
  contextOptions: {
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  },
};
const webkitMobile: ViewportConfiguration = {
  name: 'mobile-390x844',
  mode: 'viewport-and-touch-emulation',
  realDevice: false,
  contextOptions: {
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    hasTouch: true,
  },
};

const report: BaselineReport = {
  startedAt: new Date().toISOString(),
  completedAt: null,
  tools: collectToolVersions(),
  fixture: null,
  browserRuns: [],
  memoryMeasurements: [],
  failures: [],
  gaps: [
    'No physical device is attached; desktop/mobile entries are Playwright dimension and touch emulation only.',
  ],
};

async function main(): Promise<void> {
  try {
    const [fixtureModule, nativeModule, casesModule, serverModule] = await Promise.all([
      import('../data/create-fixture.js'),
      import('../data/native-query.js'),
      import('../data/query-cases.js'),
      import('../transport/file-server.js'),
    ]);
    mkdirSync(resolve(process.cwd(), 'artifacts/query-baseline'), { recursive: true });

    const fixture = fixtureModule.createFixture(FIXTURE_PATH);
    report.fixture = {
      path: fixture.path,
      rowCount: fixture.rowCount,
      sizeBytes: fixture.sizeBytes,
      schemaVersion: fixture.schemaVersion,
      sizeMiB: Number((fixture.sizeBytes / 1024 / 1024).toFixed(3)),
    };
    if (fixture.rowCount < 120_000) {
      fail('fixture', 'Default fixture must contain at least 120,000 rows', {
        actual: fixture.rowCount,
      });
    }
    if (fixture.sizeBytes <= 25 * 1024 * 1024) {
      fail('fixture', 'Default fixture must exceed 25 MiB', { actualSizeBytes: fixture.sizeBytes });
    }

    const queryCases = [...casesModule.QUERY_CASES];
    if (queryCases.length === 0) fail('query-cases', 'QUERY_CASES is empty');
    if (new Set(queryCases.map((queryCase) => queryCase.name)).size !== queryCases.length) {
      fail('query-cases', 'Query case names must be unique');
    }
    const nativeResults = new Map<string, QueryResult>();
    for (const queryCase of queryCases) {
      try {
        const result = nativeModule.executeNativeQuery(fixture.path, queryCase);
        nativeResults.set(queryCase.name, result);
      } catch (error) {
        fail('native-query', error, { queryName: queryCase.name });
      }
    }

    const indexPath = resolve(BROWSER_OUTPUT, 'index.html');
    if (!existsSync(indexPath)) {
      fail(
        'browser-build',
        'Built query page not found; run the baseline build before this runner',
        {
          expectedIndex: indexPath,
        },
      );
      return;
    }
    if (!existsSync(EDGE_EXECUTABLE)) {
      fail('edge-availability', 'Required Microsoft Edge executable was not found', {
        executablePath: EDGE_EXECUTABLE,
      });
      return;
    }

    await runConfiguration(
      'edge',
      desktop,
      fixture.path,
      fixture.sizeBytes,
      queryCases,
      nativeResults,
      serverModule.startTestFileServer,
    );
    await runConfiguration(
      'edge',
      edgeMobile,
      fixture.path,
      fixture.sizeBytes,
      queryCases,
      nativeResults,
      serverModule.startTestFileServer,
    );

    try {
      await runConfiguration(
        'webkit',
        webkitMobile,
        fixture.path,
        fixture.sizeBytes,
        queryCases,
        nativeResults,
        serverModule.startTestFileServer,
      );
    } catch (error) {
      const message = errorMessage(error);
      if (
        /executable.*(doesn't exist|not found)|browser.*not installed|playwright install/i.test(
          message,
        )
      ) {
        report.gaps.push(
          `WebKit is not installed; mobile WebKit engine checks were not run: ${message}`,
        );
      } else {
        fail('webkit-mobile', error, { viewport: webkitMobile.name });
      }
    }
  } catch (error) {
    fail('runner', error);
  } finally {
    report.completedAt = new Date().toISOString();
    mkdirSync(resolve(process.cwd(), 'artifacts/query-baseline'), { recursive: true });
    writeFileSync(REPORT_PATH, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
    process.stdout.write(`Query baseline report: ${REPORT_PATH}\n`);
    process.stdout.write(
      `Failures: ${String(report.failures.length)}; gaps: ${String(report.gaps.length)}\n`,
    );
    if (report.failures.length > 0) process.exitCode = 1;
  }
}

async function runConfiguration(
  engineName: BrowserEngine,
  viewport: ViewportConfiguration,
  databasePath: string,
  databaseSizeBytes: number,
  queryCases: readonly QueryCase[],
  nativeResults: ReadonlyMap<string, QueryResult>,
  startTestFileServer: StartTestFileServer,
): Promise<void> {
  const run: BrowserRunReport = {
    engine: engineName === 'edge' ? 'Microsoft Edge (Chromium)' : 'Playwright WebKit',
    viewport: viewport.name,
    dimensionMode: viewport.mode,
    realDevice: viewport.realDevice,
    queryCases: [],
    continuousQueries: null,
    closeFaultInjection: null,
    memory: null,
  };
  report.browserRuns.push(run);

  let browserServer: Awaited<ReturnType<typeof chromium.launchServer>> | undefined;
  let browser: Browser | undefined;
  let assetServer: AssetServer | undefined;
  let databaseServer: TestFileServer | undefined;
  let sampler: ProcessTreeSampler | undefined;
  const contexts = new Set<BrowserContext>();

  try {
    browserServer =
      engineName === 'edge'
        ? await chromium.launchServer({ executablePath: EDGE_EXECUTABLE, headless: true })
        : await webkit.launchServer({ headless: true });
    browser =
      engineName === 'edge'
        ? await chromium.connect(browserServer.wsEndpoint())
        : await webkit.connect(browserServer.wsEndpoint());
    run.browserVersion = browser.version();

    const processPid = browserServer.process().pid;
    if (typeof processPid === 'number' && Number.isSafeInteger(processPid)) {
      sampler = new ProcessTreeSampler(processPid);
      sampler.start();
    } else {
      report.gaps.push(
        `${engineName}/${viewport.name}: Playwright BrowserServer did not expose a process PID`,
      );
    }

    assetServer = await startAssetServer(BROWSER_OUTPUT);
    databaseServer = await startTestFileServer({ databasePath });
    run.assetServerPort = new URL(assetServer.baseUrl).port;
    run.databaseServerPort = new URL(databaseServer.baseUrl).port;
    assert.notEqual(
      run.assetServerPort,
      run.databaseServerPort,
      'Static and database services must use different ports',
    );

    const caseRecords: BrowserQueryCaseReport[] = [];
    run.queryCases = caseRecords;
    for (const queryCase of queryCases) {
      const record: BrowserQueryCaseReport = {
        name: queryCase.name,
        selective: queryCase.selective,
        cold: null,
        warm: null,
      };
      caseRecords.push(record);
      let context: BrowserContext | undefined;
      let page: Page | undefined;
      try {
        context = await browser.newContext(viewport.contextOptions);
        contexts.add(context);
        page = await context.newPage();
        await openBaselinePage(page, assetServer.baseUrl);

        databaseServer.clearTransfers();
        const coldStarted = performance.now();
        const openStarted = performance.now();
        await withTimeout(
          page.evaluate(
            (databaseUrl) => window.queryBaseline.open(databaseUrl),
            databaseServer.databaseUrl,
          ),
          OPERATION_TIMEOUT_MS,
          `cold open ${queryCase.name}`,
        );
        const openElapsedMs = performance.now() - openStarted;
        const queryStarted = performance.now();
        const coldResult = await withTimeout(
          page.evaluate((currentCase) => window.queryBaseline.query(currentCase), queryCase),
          OPERATION_TIMEOUT_MS,
          `cold query ${queryCase.name}`,
        );
        const coldElapsedMs = performance.now() - coldStarted;
        const coldTransfers = databaseServer.getTransfers();
        record.cold = {
          ...transferMetrics(coldTransfers),
          openMs: openElapsedMs,
          queryMs: performance.now() - queryStarted,
          elapsedMs: coldElapsedMs,
          result: coldResult,
        };
        compareResult(
          queryCase,
          coldResult,
          nativeResults.get(queryCase.name),
          engineName,
          viewport.name,
          'cold',
        );
        if (queryCase.selective && transferMetrics(coldTransfers).bytesSent >= databaseSizeBytes) {
          fail(
            'selective-read-volume',
            'Selective cold query must read less than the complete database',
            {
              engine: engineName,
              viewport: viewport.name,
              queryName: queryCase.name,
              bytesSent: transferMetrics(coldTransfers).bytesSent,
              databaseSizeBytes,
            },
          );
        }

        databaseServer.clearTransfers();
        const warmStarted = performance.now();
        const warmResult = await withTimeout(
          page.evaluate((currentCase) => window.queryBaseline.query(currentCase), queryCase),
          OPERATION_TIMEOUT_MS,
          `warm query ${queryCase.name}`,
        );
        const warmElapsedMs = performance.now() - warmStarted;
        const warmTransfers = databaseServer.getTransfers();
        record.warm = {
          ...transferMetrics(warmTransfers),
          elapsedMs: warmElapsedMs,
          result: warmResult,
        };
        compareResult(
          queryCase,
          warmResult,
          nativeResults.get(queryCase.name),
          engineName,
          viewport.name,
          'warm',
        );
      } catch (error) {
        fail('browser-query', error, {
          engine: engineName,
          viewport: viewport.name,
          queryName: queryCase.name,
        });
      } finally {
        if (page) {
          try {
            const closeStarted = performance.now();
            await withTimeout(
              page.evaluate(() => window.queryBaseline.close()),
              CLOSE_TIMEOUT_MS,
              'driver.close',
            );
            record.closeMs = performance.now() - closeStarted;
          } catch (error) {
            fail('driver-close', error, {
              engine: engineName,
              viewport: viewport.name,
              queryName: queryCase.name,
            });
          }
        }
        if (context) {
          contexts.delete(context);
          await closeContext(context, engineName, viewport.name);
        }
      }
    }

    run.continuousQueries = await runContinuousQueries(
      browser,
      viewport,
      assetServer.baseUrl,
      databaseServer,
      queryCases[0],
      nativeResults.get(queryCases[0]?.name ?? ''),
      engineName,
      databaseSizeBytes,
    );

    if (engineName === 'edge' && viewport.name === desktop.name) {
      run.closeFaultInjection = await runCloseFaultInjection(
        browser,
        viewport,
        assetServer.baseUrl,
        databaseServer,
        queryCases[0],
        nativeResults.get(queryCases[0]?.name ?? ''),
        engineName,
      );
    }
  } catch (error) {
    if (
      engineName === 'webkit' &&
      /executable.*(doesn't exist|not found)|browser.*not installed|playwright install/i.test(
        errorMessage(error),
      )
    ) {
      throw error;
    }
    fail('browser-configuration', error, { engine: engineName, viewport: viewport.name });
  } finally {
    for (const context of contexts) await closeContext(context, engineName, viewport.name);
    if (sampler) {
      const memory: MemoryReport = await sampler.stop();
      run.memory = memory;
      report.memoryMeasurements.push({ engine: engineName, viewport: viewport.name, ...memory });
      if (!memory.available) {
        report.gaps.push(
          `${engineName}/${viewport.name}: process-tree working set could not be measured: ${memory.errors.join('; ') || 'no samples'}`,
        );
      }
    } else {
      const memory = {
        available: false,
        scope: 'Unavailable; no isolated Playwright BrowserServer PID was exposed',
        samplingIntervalMs: 250,
        sampleCount: 0,
        peakWorkingSetBytes: null,
        lastSample: null,
        errors: [],
      } satisfies MemoryReport;
      run.memory = memory;
      report.memoryMeasurements.push({ engine: engineName, viewport: viewport.name, ...memory });
      report.gaps.push(
        `${engineName}/${viewport.name}: browser process-tree working set was not sampled`,
      );
    }
    if (browser) {
      try {
        await browser.close();
      } catch (error) {
        fail('browser-close', error, { engine: engineName, viewport: viewport.name });
      }
    }
    if (browserServer) {
      try {
        await browserServer.close();
      } catch (error) {
        fail('browser-server-close', error, { engine: engineName, viewport: viewport.name });
      }
    }
    if (databaseServer) {
      try {
        await databaseServer.close();
      } catch (error) {
        fail('database-server-close', error, { engine: engineName, viewport: viewport.name });
      }
    }
    if (assetServer) {
      try {
        await assetServer.close();
      } catch (error) {
        fail('asset-server-close', error, { engine: engineName, viewport: viewport.name });
      }
    }
  }
}

async function openBaselinePage(page: Page, assetBaseUrl: string): Promise<void> {
  await page.goto(`${assetBaseUrl}/index.html`, {
    waitUntil: 'load',
    timeout: OPERATION_TIMEOUT_MS,
  });
  await page.waitForFunction(
    () =>
      typeof window.queryBaseline.open === 'function' &&
      typeof window.queryBaseline.query === 'function',
    undefined,
    { timeout: OPERATION_TIMEOUT_MS },
  );
}

async function runContinuousQueries(
  browser: Browser,
  viewport: ViewportConfiguration,
  assetBaseUrl: string,
  databaseServer: TestFileServer,
  queryCase: QueryCase | undefined,
  expected: QueryResult | undefined,
  engine: BrowserEngine,
  databaseSizeBytes: number,
): Promise<ContinuousQueriesReport> {
  if (!queryCase) throw new Error('At least one query case is required for the 40-query run');
  const context = await browser.newContext(viewport.contextOptions);
  try {
    const page = await context.newPage();
    await openBaselinePage(page, assetBaseUrl);
    await page.evaluate(
      (databaseUrl) => window.queryBaseline.open(databaseUrl),
      databaseServer.databaseUrl,
    );
    const results: ContinuousQuerySample[] = [];
    for (let index = 0; index < 40; index += 1) {
      databaseServer.clearTransfers();
      const started = performance.now();
      const result = await withTimeout(
        page.evaluate((currentCase) => window.queryBaseline.query(currentCase), queryCase),
        OPERATION_TIMEOUT_MS,
        `continuous query ${String(index + 1)}`,
      );
      const elapsedMs = performance.now() - started;
      compareResult(
        queryCase,
        result,
        expected,
        engine,
        viewport.name,
        `continuous-${String(index + 1)}`,
      );
      results.push({
        index: index + 1,
        elapsedMs,
        result,
        ...transferMetrics(databaseServer.getTransfers()),
      });
    }
    const closeStarted = performance.now();
    await withTimeout(
      page.evaluate(() => window.queryBaseline.close()),
      CLOSE_TIMEOUT_MS,
      'continuous driver.close',
    );
    return {
      count: results.length,
      databaseSizeBytes,
      results,
      closeMs: performance.now() - closeStarted,
    };
  } finally {
    await closeContext(context, engine, viewport.name);
  }
}

async function runCloseFaultInjection(
  browser: Browser,
  viewport: ViewportConfiguration,
  assetBaseUrl: string,
  databaseServer: TestFileServer,
  queryCase: QueryCase | undefined,
  expected: QueryResult | undefined,
  engine: BrowserEngine,
): Promise<CloseFaultInjectionReport> {
  if (!queryCase) throw new Error('A query case is required for close fault injection');
  const hangingServer: HangingRangeServer = await startHangingRangeServer();
  const context = await browser.newContext(viewport.contextOptions);
  try {
    const page = await context.newPage();
    await openBaselinePage(page, assetBaseUrl);
    const pending = page.evaluate(
      async (args): Promise<PendingCallOutcome> => {
        try {
          await window.queryBaseline.open(args.databaseUrl);
          const result = await window.queryBaseline.query(args.queryCase);
          return { ok: true, result };
        } catch (error) {
          return { ok: false, error: error instanceof Error ? error.message : String(error) };
        }
      },
      { databaseUrl: `${hangingServer.baseUrl}/fixture.sqlite`, queryCase },
    );
    await hangingServer.waitForRequest(OPERATION_TIMEOUT_MS);

    const closeStarted = performance.now();
    await withTimeout(
      page.evaluate(() => window.queryBaseline.close()),
      CLOSE_TIMEOUT_MS,
      'driver.close with pending Range request',
    );
    const closeMs = performance.now() - closeStarted;
    const pendingOutcome = await withTimeout(
      pending,
      CLOSE_TIMEOUT_MS,
      'pending open/query after driver.close',
    );
    if (pendingOutcome.ok) {
      fail('close-pending-call', 'Closing the driver must reject a pending open/query', {
        engine,
        viewport: viewport.name,
      });
    }
    await withTimeout(
      page.evaluate(() => window.queryBaseline.close()),
      CLOSE_TIMEOUT_MS,
      'repeated driver.close',
    );

    await page.evaluate(
      (databaseUrl) => window.queryBaseline.open(databaseUrl),
      databaseServer.databaseUrl,
    );
    const reopened = await withTimeout(
      page.evaluate((currentCase) => window.queryBaseline.query(currentCase), queryCase),
      OPERATION_TIMEOUT_MS,
      'query after reopen',
    );
    compareResult(queryCase, reopened, expected, engine, viewport.name, 'after-close-reopen');
    await withTimeout(
      page.evaluate(() => window.queryBaseline.close()),
      CLOSE_TIMEOUT_MS,
      'close after reopen',
    );
    return {
      hangingRequests: hangingServer.hits,
      pendingOutcome,
      closeMs,
      closeTimeoutMs: CLOSE_TIMEOUT_MS,
      reopenedResult: reopened,
      reopenSucceeded: true,
    };
  } catch (error) {
    fail('close-fault-injection', error, { engine, viewport: viewport.name });
    return {
      hangingRequests: hangingServer.hits,
      error: errorMessage(error),
      closeTimeoutMs: CLOSE_TIMEOUT_MS,
    };
  } finally {
    await hangingServer.close();
    await closeContext(context, engine, viewport.name);
  }
}

function transferMetrics(samples: readonly TransferSample[]): TransferMetrics {
  const statusCounts: Record<string, number> = {};
  for (const sample of samples)
    statusCounts[String(sample.status)] = (statusCounts[String(sample.status)] ?? 0) + 1;
  return {
    requests: samples.length,
    bytesSent: samples.reduce((total, sample) => total + sample.bytesSent, 0),
    partialContentResponses: samples.filter((sample) => sample.status === 206).length,
    statusCounts,
    transfers: samples,
  };
}

function compareResult(
  queryCase: QueryCase,
  actual: QueryResult,
  expected: QueryResult | undefined,
  engine: BrowserEngine,
  viewport: string,
  phase: string,
): void {
  if (!expected) {
    fail('result-comparison', 'Native reference result is unavailable', {
      queryName: queryCase.name,
      engine,
      viewport,
      phase,
    });
    return;
  }
  try {
    assert.deepEqual(
      { columns: actual.columns, rows: actual.rows },
      { columns: expected.columns, rows: expected.rows },
    );
  } catch (error) {
    fail('result-comparison', error, { queryName: queryCase.name, engine, viewport, phase });
  }
}

async function closeContext(
  context: BrowserContext,
  engine: BrowserEngine,
  viewport: string,
): Promise<void> {
  try {
    await withTimeout(context.close(), CLOSE_TIMEOUT_MS, 'browser context.close');
  } catch (error) {
    fail('context-close', error, { engine, viewport });
  }
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(() => {
          reject(new Error(`${label} timed out after ${String(timeoutMs)}ms`));
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function collectToolVersions(): Record<string, string | null> {
  const names = ['@playwright/test', 'better-sqlite3', 'sqlite-wasm-http', 'vite', 'vitest', 'tsx'];
  const versions: Record<string, string | null> = {
    node: process.version,
    platform: `${process.platform} ${process.arch}`,
  };
  for (const name of names) {
    try {
      const path = resolve(process.cwd(), 'node_modules', ...name.split('/'), 'package.json');
      const packageJson = JSON.parse(readFileSync(path, 'utf8')) as { version?: string };
      versions[name] = packageJson.version ?? null;
    } catch {
      versions[name] = null;
    }
  }
  return versions;
}

function fail(
  stage: string,
  error: unknown,
  details: Readonly<Record<string, ReportJson>> = {},
): void {
  report.failures.push({ stage, message: errorMessage(error), details } satisfies FailureRecord);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

void main();
