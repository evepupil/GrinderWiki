import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium, type Browser } from '@playwright/test';
import { loadAcceptanceData, acceptancePaths, type AcceptanceData } from './probe-data.js';
import { runHomeProbes } from './probe-home.js';
import { runProductProbes } from './probe-product.js';
import { recordCheck, recordFailure, writeReport, createReport } from './report.js';
import { runStaticProbes } from './probe-static.js';
import { startBuiltSiteServer, type BuiltSiteServer } from './serve-built-site.js';

async function main(): Promise<void> {
  const paths = acceptancePaths();
  const report = createReport(paths);
  let data: AcceptanceData | undefined;
  let server: BuiltSiteServer | undefined;
  let browser: Browser | undefined;

  try {
    await mkdir(paths.outputDirectory, { recursive: true });
    data = await loadAcceptanceData(paths);
    report.runtime.databaseUrl = data.reader.manifest.databaseUrl;

    server = await startBuiltSiteServer(paths.siteDirectory);
    report.runtime.baseUrl = server.baseUrl;
    browser = await chromium.launch({ channel: 'msedge', headless: true });
    report.runtime.browserVersion = browser.version();

    await runStaticProbes(browser, server.baseUrl, data, report);
    await runHomeProbes(browser, server.baseUrl, data, report);
    await runProductProbes(browser, server.baseUrl, data, report);

    await recordCheck(
      report,
      'browser-diagnostics-clean',
      'No unexpected page errors, critical request failures, console errors, or hydration warnings',
      () => {
        const unexpected = report.diagnostics.filter((entry) => !entry.expected);
        assert.deepEqual(unexpected, [], 'Unexpected browser diagnostics were recorded');
      },
    );
  } catch (error) {
    recordFailure(
      report,
      'acceptance-runner-prerequisites-or-setup',
      'Prepared public data, a built static site with its catalog database, and installed Microsoft Edge are available',
      error,
    );
  } finally {
    report.intentionalFailureActive = false;
    if (browser !== undefined) {
      try {
        await browser.close();
      } catch (error) {
        recordFailure(report, 'cleanup-browser', 'Microsoft Edge closes cleanly', error);
      }
    }
    if (server !== undefined) {
      try {
        await server.close();
      } catch (error) {
        recordFailure(
          report,
          'cleanup-http-server',
          'Static HTTP server and open connections close cleanly',
          error,
        );
      }
    }
    if (data !== undefined) {
      try {
        data.reader.close();
      } catch (error) {
        recordFailure(
          report,
          'cleanup-prepared-reader',
          'Prepared public reader closes cleanly',
          error,
        );
      }
    }

    try {
      const reportPath = await writeReport(report);
      const passed = report.checks.filter((check) => check.status === 'passed').length;
      const failed = report.checks.filter((check) => check.status === 'failed').length;
      process.stdout.write(
        `${JSON.stringify({ status: report.status, passed, failed, screenshots: report.screenshots.length, report: reportPath })}\n`,
      );
    } catch (error) {
      process.stderr.write(`Could not write acceptance report: ${String(error)}\n`);
      report.failures.push({
        test: 'write-report',
        expected: 'Machine-readable report is written under artifacts/grinders/acceptance',
        actual: String(error),
        message: String(error),
      });
    }
    if (report.failures.length > 0) process.exitCode = 1;
  }
}

void main();
