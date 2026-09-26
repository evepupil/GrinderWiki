import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

export interface CheckRecord {
  readonly name: string;
  readonly status: 'passed' | 'failed';
  readonly durationMs: number;
  readonly message?: string;
}

export interface FailureRecord {
  readonly test: string;
  readonly expected: string;
  readonly actual: string;
  readonly message: string;
}

export interface BrowserDiagnostic {
  readonly scenario: string;
  readonly kind: 'pageerror' | 'console-error' | 'request-failed' | 'hydration-warning';
  readonly message: string;
  readonly url?: string;
  readonly resourceType?: string;
  readonly expected?: boolean;
}

export interface ScreenshotRecord {
  readonly name: string;
  readonly path: string;
  readonly viewport: string;
  readonly realDevice: false;
  readonly mode: 'desktop' | 'viewport-emulation' | 'viewport-and-touch-emulation';
}

export interface M1AcceptanceReport {
  readonly title: string;
  readonly startedAt: string;
  completedAt: string | null;
  status: 'running' | 'passed' | 'failed';
  runtime: {
    readonly siteDirectory: string;
    readonly preparedDirectory: string;
    readonly outputDirectory: string;
    databaseUrl: string | null;
    baseUrl: string | null;
    browser: string;
    browserVersion: string | null;
    readonly physicalDevice: false;
  };
  checks: CheckRecord[];
  failures: FailureRecord[];
  screenshots: ScreenshotRecord[];
  diagnostics: BrowserDiagnostic[];
  gaps: string[];
  intentionalFailureActive: boolean;
}

export function createReport(options: {
  siteDirectory: string;
  preparedDirectory: string;
  outputDirectory: string;
}): M1AcceptanceReport {
  return {
    title: 'M1 built-site real acceptance',
    startedAt: new Date().toISOString(),
    completedAt: null,
    status: 'running',
    runtime: {
      ...options,
      databaseUrl: null,
      baseUrl: null,
      browser: 'Microsoft Edge (installed channel: msedge)',
      browserVersion: null,
      physicalDevice: false,
    },
    checks: [],
    failures: [],
    screenshots: [],
    diagnostics: [],
    gaps: [
      'Mobile and dark-mode runs use Playwright viewport/color-scheme emulation; no physical device was used.',
    ],
    intentionalFailureActive: false,
  };
}

export async function recordCheck(
  report: M1AcceptanceReport,
  name: string,
  expected: string,
  run: () => Promise<void> | void,
): Promise<boolean> {
  const started = performance.now();
  try {
    await run();
    report.checks.push({
      name,
      status: 'passed',
      durationMs: Math.round(performance.now() - started),
    });
    return true;
  } catch (error) {
    const message = errorMessage(error);
    report.checks.push({
      name,
      status: 'failed',
      durationMs: Math.round(performance.now() - started),
      message,
    });
    report.failures.push({ test: name, expected, actual: message, message });
    return false;
  }
}

export function recordFailure(
  report: M1AcceptanceReport,
  test: string,
  expected: string,
  error: unknown,
): void {
  const message = errorMessage(error);
  report.checks.push({ name: test, status: 'failed', durationMs: 0, message });
  report.failures.push({ test, expected, actual: message, message });
}

export async function writeReport(report: M1AcceptanceReport): Promise<string> {
  report.completedAt = new Date().toISOString();
  report.status = report.failures.length === 0 ? 'passed' : 'failed';
  await mkdir(report.runtime.outputDirectory, { recursive: true });
  const reportPath = path.join(report.runtime.outputDirectory, 'report.json');
  const serializable = { ...report };
  delete (serializable as Partial<M1AcceptanceReport>).intentionalFailureActive;
  await writeFile(reportPath, `${JSON.stringify(serializable, null, 2)}\n`, 'utf8');
  return reportPath;
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) return `${error.name}: ${error.message}`;
  return String(error);
}
