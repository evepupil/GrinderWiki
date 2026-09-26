import { mkdir, readdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { unstable_dev } from 'wrangler';
import type { Unstable_DevWorker } from 'wrangler';

const PROJECT_ROOT = path.resolve(import.meta.dirname, '..', '..');
const SITE_ROOT = path.join(PROJECT_ROOT, 'artifacts', 'grinders', 'site');
const PRODUCTS_ROOT = path.join(SITE_ROOT, 'data', 'products');
const REPORT_ROOT = path.join(PROJECT_ROOT, 'artifacts', 'grinders', 'm4-worker');
const WORKER_ENTRY = path.join(PROJECT_ROOT, 'apps', 'share-worker', 'src', 'worker.ts');
const WRANGLER_CONFIG = path.join(PROJECT_ROOT, 'apps', 'share-worker', 'wrangler.local.jsonc');

type CheckStatus = 'passed' | 'failed';

interface WorkerCheck {
  readonly name: string;
  readonly status: CheckStatus;
  readonly detail?: string;
}

interface WorkerReport {
  readonly startedAt: string;
  readonly completedAt: string;
  readonly status: 'passed' | 'failed' | 'environment-error';
  readonly baseUrl: string | null;
  readonly products: readonly string[];
  readonly checks: readonly WorkerCheck[];
  readonly error?: string;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function assertCondition(condition: boolean, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

async function productSlugs(): Promise<string[]> {
  const entries = await readdir(PRODUCTS_ROOT, { withFileTypes: true });
  const slugs = entries
    .filter((entry) => entry.isFile() && entry.name.endsWith('.json'))
    .map((entry) => entry.name.slice(0, -'.json'.length))
    .sort((left, right) => left.localeCompare(right, 'en-US'));
  assertCondition(
    slugs.length >= 4,
    `Expected at least four published products, found ${String(slugs.length)}`,
  );
  return slugs.slice(0, 4);
}

function pngDimensions(bytes: Uint8Array): { readonly width: number; readonly height: number } {
  assertCondition(
    bytes.length >= 24 &&
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a,
    'Response is not a PNG image',
  );
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { width: view.getUint32(16), height: view.getUint32(20) };
}

type WorkerResponse = Awaited<ReturnType<Unstable_DevWorker['fetch']>>;

async function readResponse(worker: Unstable_DevWorker, pathname: string): Promise<WorkerResponse> {
  return worker.fetch(`http://127.0.0.1:${String(worker.port)}${pathname}`);
}

async function runCheck(
  checks: WorkerCheck[],
  name: string,
  operation: () => Promise<void>,
): Promise<void> {
  try {
    await operation();
    checks.push({ name, status: 'passed' });
  } catch (error) {
    checks.push({ name, status: 'failed', detail: errorMessage(error) });
  }
}

async function main(): Promise<void> {
  const startedAt = new Date().toISOString();
  await mkdir(REPORT_ROOT, { recursive: true });
  const checks: WorkerCheck[] = [];
  const slugs = await productSlugs();
  const firstSlug = slugs[0];
  const secondSlug = slugs[1];
  assertCondition(
    firstSlug !== undefined && secondSlug !== undefined,
    'At least two products are required',
  );
  let worker: Unstable_DevWorker | undefined;
  let status: WorkerReport['status'];
  let error: string | undefined;

  try {
    const runningWorker = await unstable_dev(WORKER_ENTRY, {
      config: WRANGLER_CONFIG,
      compatibilityDate: '2026-09-26',
      local: true,
      port: 0,
      persist: false,
      experimental: {
        watch: false,
        showInteractiveDevSession: false,
      },
    });
    worker = runningWorker;

    await runCheck(checks, 'share-two-products-png', async () => {
      const response = await readResponse(
        runningWorker,
        `/share/compare.png?product=${encodeURIComponent(firstSlug)}&product=${encodeURIComponent(secondSlug)}`,
      );
      assertCondition(
        response.status === 200,
        `Expected HTTP 200, received ${String(response.status)}`,
      );
      assertCondition(
        response.headers.get('cache-control')?.includes('public') === true,
        'PNG is not cacheable',
      );
      const bytes = new Uint8Array(await response.arrayBuffer());
      assertCondition(bytes.length > 0, 'PNG response is empty');
      const dimensions = pngDimensions(bytes);
      assertCondition(
        dimensions.width === 1200 && dimensions.height === 630,
        'PNG dimensions are not 1200x630',
      );
      await writeFile(path.join(REPORT_ROOT, 'compare-2.png'), bytes);
    });

    await runCheck(checks, 'share-four-products-png', async () => {
      const query = slugs.map((slug) => `product=${encodeURIComponent(slug)}`).join('&');
      const response = await readResponse(runningWorker, `/share/compare.png?${query}`);
      assertCondition(
        response.status === 200,
        `Expected HTTP 200, received ${String(response.status)}`,
      );
      const bytes = new Uint8Array(await response.arrayBuffer());
      assertCondition(bytes.length > 0, 'PNG response is empty');
      const dimensions = pngDimensions(bytes);
      assertCondition(
        dimensions.width === 1200 && dimensions.height === 630,
        'PNG dimensions are not 1200x630',
      );
      await writeFile(path.join(REPORT_ROOT, 'compare-4.png'), bytes);
    });

    await runCheck(checks, 'invalid-selection-is-400-no-store', async () => {
      const response = await readResponse(
        runningWorker,
        `/share/compare.png?product=${encodeURIComponent(firstSlug)}`,
      );
      assertCondition(
        response.status === 400,
        `Expected HTTP 400, received ${String(response.status)}`,
      );
      assertCondition(
        response.headers.get('cache-control') === 'no-store',
        'Invalid selection is cacheable',
      );
    });

    await runCheck(checks, 'missing-product-is-404-no-store', async () => {
      const response = await readResponse(
        runningWorker,
        '/share/compare.png?product=missing-product-one&product=missing-product-two',
      );
      assertCondition(
        response.status === 404,
        `Expected HTTP 404, received ${String(response.status)}`,
      );
      assertCondition(
        response.headers.get('cache-control') === 'no-store',
        'Missing product is cacheable',
      );
    });

    await runCheck(checks, 'compare-metadata-contains-share-image', async () => {
      const query = `product=${encodeURIComponent(firstSlug)}&product=${encodeURIComponent(secondSlug)}`;
      const response = await readResponse(runningWorker, `/compare/?${query}`);
      const html = await response.text();
      assertCondition(
        response.status === 200,
        `Expected HTTP 200, received ${String(response.status)}`,
      );
      assertCondition(
        html.includes('property="og:image"'),
        'Compare page has no og:image metadata',
      );
      assertCondition(
        html.includes('/share/compare.png?product='),
        'Compare page has no share image URL',
      );
    });

    await runCheck(checks, 'ordinary-homepage-remains-static', async () => {
      const response = await readResponse(runningWorker, '/');
      const html = await response.text();
      assertCondition(
        response.status === 200,
        `Expected HTTP 200, received ${String(response.status)}`,
      );
      assertCondition(
        (response.headers.get('content-type') ?? '').includes('text/html'),
        'Homepage is not HTML',
      );
      assertCondition(html.includes('<html'), 'Homepage body is not static HTML');
    });

    status = checks.every(({ status: checkStatus }) => checkStatus === 'passed')
      ? 'passed'
      : 'failed';
  } catch (caught) {
    error = errorMessage(caught);
    status = worker === undefined ? 'environment-error' : 'failed';
  } finally {
    if (worker !== undefined) await worker.stop();
  }

  const report: WorkerReport = {
    startedAt,
    completedAt: new Date().toISOString(),
    status,
    baseUrl: worker?.address ?? null,
    products: slugs,
    checks,
    ...(error === undefined ? {} : { error }),
  };
  await writeFile(path.join(REPORT_ROOT, 'report.json'), `${JSON.stringify(report, null, 2)}\n`);
  if (status !== 'passed') process.exitCode = 1;
}

void main().catch((error: unknown) => {
  process.stderr.write(`${errorMessage(error)}\n`);
  process.exitCode = 1;
});
