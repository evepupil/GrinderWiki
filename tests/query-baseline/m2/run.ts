import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { chromium, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { parseCategory } from '@wiki-forge/catalog';
import type { QueryCase, QueryResult, TestFileServer, TransferSample } from '../contracts.js';
import { executeNativeQuery } from '../data/native-query.js';
import { startTestFileServer } from '../transport/file-server.js';
import { startAssetServer } from '../runner/test-servers.js';
import { createCatalogFixture } from './fixture.js';
import {
  buildHyphenVariantCases,
  buildScenarioPlans,
  deriveScenarioInputs,
  toQueryCase,
  type ScenarioPlan,
} from './plans.js';
import { expectationFor } from './expectations.js';
import type {
  FailureRecord,
  FixtureReport,
  M2BaselineReport,
  ReportJson,
  ScenarioBrowserReport,
  TransferMetrics,
  ViewportReport,
} from './report-types.js';

const EDGE_EXECUTABLE = String.raw`C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe`;
const ARTIFACT_DIR = resolve(process.cwd(), 'artifacts/query-baseline/m2');
const FIXTURE_PATH = resolve(ARTIFACT_DIR, 'catalog.sqlite');
const REPORT_PATH = resolve(ARTIFACT_DIR, 'report.json');
const BROWSER_OUTPUT = resolve(process.cwd(), 'artifacts/query-baseline/browser');
const CATEGORY_PATH = resolve(process.cwd(), 'sites/grinders/category.json');
const OPERATION_TIMEOUT_MS = 60_000;
const CLOSE_TIMEOUT_MS = 5_000;

interface ViewportConfiguration {
  readonly name: string;
  readonly mode: string;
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
  contextOptions: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
};

const mobile: ViewportConfiguration = {
  name: 'mobile-390x844',
  mode: 'viewport-and-touch-emulation',
  contextOptions: {
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  },
};

const report: M2BaselineReport = {
  startedAt: new Date().toISOString(),
  completedAt: null,
  tools: collectToolVersions(),
  fixture: null,
  cors: { checked: false, allowOrigin: null, exposedHeaders: null },
  nativeScenarios: [],
  viewports: [],
  failures: [],
  gaps: [
    'No physical device is attached; the mobile entry is Playwright 390x844 touch emulation only.',
  ],
};

async function main(): Promise<void> {
  try {
    mkdirSync(ARTIFACT_DIR, { recursive: true });
    const category = parseCategory(JSON.parse(readFileSync(CATEGORY_PATH, 'utf8')));
    const fixture = createCatalogFixture(FIXTURE_PATH);
    report.fixture = fixture satisfies FixtureReport;
    if (fixture.rowCount < 60_000) {
      fail('fixture', 'M2 catalog fixture must contain at least 60,000 rows', {
        actual: fixture.rowCount,
      });
    }
    if (fixture.sizeBytes <= 25 * 1024 * 1024) {
      fail('fixture', 'M2 catalog fixture must exceed 25 MiB', {
        actualSizeBytes: fixture.sizeBytes,
      });
    }
    if (fixture.pageSize !== 4096) {
      fail('fixture', 'M2 catalog fixture must use 4096-byte pages', { actual: fixture.pageSize });
    }

    const inputs = deriveScenarioInputs(category, fixture.rowCount);
    const plans = buildScenarioPlans(inputs);
    if (plans.length !== 7) {
      fail('scenario-plans', 'Exactly seven M2 scenarios are required', { actual: plans.length });
    }

    const nativeByScenario = new Map<string, QueryResult>();
    const hyphenCases = buildHyphenVariantCases(inputs);
    const hyphenResult = runNative(hyphenCases.hyphen, fixture.path);
    const plainResult = runNative(hyphenCases.plain, fixture.path);
    for (const plan of plans) {
      runNativeScenario(plan, inputs, fixture, nativeByScenario, plainResult);
    }
    if (hyphenResult) nativeByScenario.set('hyphen-variant', hyphenResult);

    if (!existsSync(resolve(BROWSER_OUTPUT, 'index.html'))) {
      fail('browser-build', 'Built query page not found; run baseline:build first', {
        expected: resolve(BROWSER_OUTPUT, 'index.html'),
      });
      return;
    }
    if (!existsSync(EDGE_EXECUTABLE)) {
      fail('edge-availability', 'Microsoft Edge executable was not found', {
        executablePath: EDGE_EXECUTABLE,
      });
      return;
    }

    for (const viewport of [desktop, mobile]) {
      await runViewport(viewport, fixture.path, fixture.sizeBytes, plans, nativeByScenario);
    }
  } catch (error) {
    fail('runner', error);
  } finally {
    report.completedAt = new Date().toISOString();
    mkdirSync(ARTIFACT_DIR, { recursive: true });
    writeFileSync(REPORT_PATH, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
    process.stdout.write(`M2 baseline report: ${REPORT_PATH}\n`);
    process.stdout.write(
      `Failures: ${String(report.failures.length)}; viewports: ${String(report.viewports.length)}\n`,
    );
    if (report.failures.length > 0) process.exitCode = 1;
  }
}

function runNative(queryCase: QueryCase, databasePath: string): QueryResult | undefined {
  try {
    return executeNativeQuery(databasePath, queryCase);
  } catch (error) {
    fail('native-query', error, { queryName: queryCase.name });
    return undefined;
  }
}

function runNativeScenario(
  plan: ScenarioPlan,
  inputs: ReturnType<typeof deriveScenarioInputs>,
  fixture: FixtureReport,
  nativeByScenario: Map<string, QueryResult>,
  spaceVariant: QueryResult | undefined,
): void {
  let result: QueryResult;
  try {
    result = executeNativeQuery(fixture.path, toQueryCase(plan));
  } catch (error) {
    fail('native-query', error, { queryName: plan.id });
    return;
  }
  const queryCase = toQueryCase(plan);
  nativeByScenario.set(plan.id, result);
  const computed = expectationFor(
    plan.id,
    inputs,
    fixture.rowCount,
    result,
    plan.id === 'hyphen-variant' ? spaceVariant : undefined,
  );
  if (!computed.matched) {
    fail('native-expectation', `Hand-computed expectation failed for ${plan.id}`, {
      detail: computed.detail ?? 'mismatch',
      expectation: computed.expectation as ReportJson,
      columns: [...result.columns],
    });
  }
  report.nativeScenarios.push({
    id: plan.id,
    title: plan.title,
    selective: plan.selective,
    sql: queryCase.sql,
    bindings: [...queryCase.bindings],
    result,
    handComputedExpectation: computed.expectation as ReportJson,
    expectationMatched: computed.matched,
  });
}

async function runViewport(
  viewport: ViewportConfiguration,
  databasePath: string,
  databaseSizeBytes: number,
  plans: readonly ScenarioPlan[],
  nativeByScenario: ReadonlyMap<string, QueryResult>,
): Promise<void> {
  const entry: ViewportReport = {
    name: viewport.name,
    mode: viewport.mode,
    realDevice: false,
    width: viewport.contextOptions.viewport.width,
    height: viewport.contextOptions.viewport.height,
    browserVersion: null,
    assetServerPort: null,
    databaseServerPort: null,
    scenarios: [],
  };
  report.viewports.push(entry);

  let browserServer: Awaited<ReturnType<typeof chromium.launchServer>> | undefined;
  let browser: Browser | undefined;
  let assetServer: Awaited<ReturnType<typeof startAssetServer>> | undefined;
  let databaseServer: TestFileServer | undefined;
  const contexts = new Set<BrowserContext>();

  try {
    browserServer = await chromium.launchServer({
      executablePath: EDGE_EXECUTABLE,
      headless: true,
    });
    browser = await chromium.connect(browserServer.wsEndpoint());
    entry.browserVersion = browser.version();

    assetServer = await startAssetServer(BROWSER_OUTPUT);
    databaseServer = await startTestFileServer({ databasePath });
    entry.assetServerPort = new URL(assetServer.baseUrl).port;
    entry.databaseServerPort = new URL(databaseServer.baseUrl).port;
    if (entry.assetServerPort === entry.databaseServerPort) {
      fail('cors-ports', 'Asset and database servers must use different ports', {
        viewport: viewport.name,
      });
    }
    await recordCors(databaseServer);

    const records: ScenarioBrowserReport[] = [];
    entry.scenarios = records;
    for (const plan of plans) {
      const record: ScenarioBrowserReport = {
        id: plan.id,
        title: plan.title,
        selective: plan.selective,
        matchesNative: false,
        cold: null,
        warm: null,
      };
      records.push(record);
      let context: BrowserContext | undefined;
      let page: Page | undefined;
      try {
        context = await browser.newContext(viewport.contextOptions);
        contexts.add(context);
        page = await context.newPage();
        await openBaselinePage(page, assetServer.baseUrl);

        const queryCase = toQueryCase(plan);

        databaseServer.clearTransfers();
        const coldStarted = performance.now();
        const openStarted = performance.now();
        await withTimeout(
          page.evaluate((url) => window.queryBaseline.open(url), databaseServer.databaseUrl),
          OPERATION_TIMEOUT_MS,
          `cold open ${plan.id}`,
        );
        const openMs = performance.now() - openStarted;
        const queryStarted = performance.now();
        const coldResult = await withTimeout(
          page.evaluate((current) => window.queryBaseline.query(current), queryCase),
          OPERATION_TIMEOUT_MS,
          `cold query ${plan.id}`,
        );
        const coldQueryMs = performance.now() - queryStarted;
        const coldElapsedMs = performance.now() - coldStarted;
        const coldTransfers = databaseServer.getTransfers();
        record.cold = {
          ...transferMetrics(coldTransfers),
          openMs,
          queryMs: coldQueryMs,
          elapsedMs: coldElapsedMs,
          result: coldResult,
        };
        const expected = nativeByScenario.get(plan.id);
        const coldMatches = compareResult(plan, coldResult, expected, viewport.name, 'cold');
        if (plan.selective && transferMetrics(coldTransfers).bytesSent >= databaseSizeBytes) {
          fail(
            'selective-read-volume',
            'Selective cold query must read less than the whole database',
            {
              viewport: viewport.name,
              scenario: plan.id,
              bytesSent: transferMetrics(coldTransfers).bytesSent,
              databaseSizeBytes,
            },
          );
        }

        databaseServer.clearTransfers();
        const warmStarted = performance.now();
        const warmResult = await withTimeout(
          page.evaluate((current) => window.queryBaseline.query(current), queryCase),
          OPERATION_TIMEOUT_MS,
          `warm query ${plan.id}`,
        );
        const warmElapsedMs = performance.now() - warmStarted;
        const warmTransfers = databaseServer.getTransfers();
        record.warm = {
          ...transferMetrics(warmTransfers),
          elapsedMs: warmElapsedMs,
          result: warmResult,
        };
        const warmMatches = compareResult(plan, warmResult, expected, viewport.name, 'warm');
        record.matchesNative = coldMatches && warmMatches;
      } catch (error) {
        fail('browser-scenario', error, { viewport: viewport.name, scenario: plan.id });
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
            fail('driver-close', error, { viewport: viewport.name, scenario: plan.id });
          }
        }
        if (context) {
          contexts.delete(context);
          try {
            await withTimeout(context.close(), CLOSE_TIMEOUT_MS, 'context.close');
          } catch (error) {
            fail('context-close', error, { viewport: viewport.name, scenario: plan.id });
          }
        }
      }
    }
  } catch (error) {
    entry.error = errorMessage(error);
    fail('browser-viewport', error, { viewport: viewport.name });
  } finally {
    for (const context of contexts) {
      try {
        await withTimeout(context.close(), CLOSE_TIMEOUT_MS, 'context.close');
      } catch (error) {
        fail('context-close', error, { viewport: viewport.name });
      }
    }
    if (browser) {
      try {
        await browser.close();
      } catch (error) {
        fail('browser-close', error, { viewport: viewport.name });
      }
    }
    if (browserServer) {
      try {
        await browserServer.close();
      } catch (error) {
        fail('browser-server-close', error, { viewport: viewport.name });
      }
    }
    if (databaseServer) {
      try {
        await databaseServer.close();
      } catch (error) {
        fail('database-server-close', error, { viewport: viewport.name });
      }
    }
    if (assetServer) {
      try {
        await assetServer.close();
      } catch (error) {
        fail('asset-server-close', error, { viewport: viewport.name });
      }
    }
  }
}

async function recordCors(databaseServer: TestFileServer): Promise<void> {
  try {
    const response = await fetch(databaseServer.databaseUrl, {
      method: 'HEAD',
      headers: { Origin: 'http://127.0.0.1:1' },
    });
    report.cors = {
      checked: true,
      allowOrigin: response.headers.get('access-control-allow-origin'),
      exposedHeaders: response.headers.get('access-control-expose-headers'),
    };
    if (report.cors.allowOrigin !== '*') {
      fail('cors', 'Database server must expose an Access-Control-Allow-Origin header', {
        allowOrigin: report.cors.allowOrigin,
      });
    }
  } catch (error) {
    fail('cors', error);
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

function compareResult(
  plan: ScenarioPlan,
  actual: QueryResult,
  expected: QueryResult | undefined,
  viewport: string,
  phase: string,
): boolean {
  if (!expected) {
    fail('result-comparison', 'Native reference result is unavailable', {
      scenario: plan.id,
      viewport,
      phase,
    });
    return false;
  }
  const sameColumns =
    actual.columns.length === expected.columns.length &&
    actual.columns.every((column, index) => column === expected.columns[index]);
  const sameRows =
    actual.rows.length === expected.rows.length &&
    actual.rows.every((row, rowIndex) => {
      const reference = expected.rows[rowIndex];
      return (
        row.length === reference?.length &&
        row.every((value, columnIndex) => value === reference[columnIndex])
      );
    });
  if (!sameColumns || !sameRows) {
    fail('result-comparison', 'Browser result differs from the native plan result', {
      scenario: plan.id,
      viewport,
      phase,
      actualColumns: [...actual.columns],
      expectedColumns: [...expected.columns],
      actualRowCount: actual.rows.length,
      expectedRowCount: expected.rows.length,
    });
    return false;
  }
  return true;
}

function transferMetrics(samples: readonly TransferSample[]): TransferMetrics {
  const statusCounts: Record<string, number> = {};
  for (const sample of samples) {
    statusCounts[String(sample.status)] = (statusCounts[String(sample.status)] ?? 0) + 1;
  }
  return {
    requests: samples.length,
    bytesSent: samples.reduce((total, sample) => total + sample.bytesSent, 0),
    partialContentResponses: samples.filter((sample) => sample.status === 206).length,
    statusCounts,
    transfers: [...samples],
  };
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
