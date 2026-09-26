import { readFile } from 'node:fs/promises';
import { Buffer } from 'node:buffer';
import path from 'node:path';
import {
  assertDirectoryPath,
  assertRegularFile,
  discoverPublicAssets,
  isWithin,
  safeRelativePath,
  sha256File,
} from './files.js';
import { hashJson, stableJson } from './plan.js';
import { hashWorkerInputs } from './worker-inputs.js';
import type { ReleasePlan, ReleaseDatabaseSample } from './types.js';

const CORS_EXPOSED_HEADERS = [
  'accept-ranges',
  'content-length',
  'content-range',
  'content-encoding',
] as const;
const MAX_RANGE_BYTES = 1;

export interface VerifyRemoteDatabaseOptions {
  readonly url: string;
  readonly expectedSizeBytes: number;
  readonly origin: string;
  readonly samples: readonly ReleaseDatabaseSample[];
  readonly fetcher?: typeof fetch;
  readonly timeoutMs?: number;
}

export async function verifyPlanFreshness(plan: ReleasePlan): Promise<void> {
  validatePlanShape(plan);
  const persistedPath = path.join(plan.releaseDirectory, 'plan.json');
  const persistedInfo = await assertRegularFile(
    persistedPath,
    'Persisted release plan',
    plan.releaseDirectory,
  );
  const persisted: unknown = JSON.parse(await readFile(persistedInfo.path, 'utf8'));
  if (stableJson(persisted) !== stableJson(plan)) {
    throw new Error('Release plan object differs from the reviewed plan.json; recreate the plan.');
  }

  const sourceRoot = await assertDirectoryPath(plan.sourceDirectory, 'Built site directory');
  const preparedRoot = await assertDirectoryPath(plan.preparedDirectory, 'Prepared site directory');
  if (
    !isWithin(preparedRoot, plan.database.localPath) ||
    !isWithin(preparedRoot, plan.manifestPath)
  ) {
    throw new Error('Release plan prepared paths escape their source directory.');
  }

  const sourceFiles = await discoverPublicAssets(sourceRoot);
  assertSamePaths(
    plan.files.map(({ path: relativePath }) => relativePath),
    sourceFiles.map(({ relativePath }) => relativePath),
    'Built site file set changed',
  );
  for (const [index, current] of sourceFiles.entries()) {
    const planned = plan.files[index];
    if (planned?.sizeBytes !== current.sizeBytes) {
      throw new Error(`Built site asset size changed: ${current.relativePath}`);
    }
    if ((await sha256File(current.absolutePath)) !== planned.sha256) {
      throw new Error(`Built site asset changed after plan creation: ${current.relativePath}`);
    }
  }

  const copiedFiles = await discoverPublicAssets(plan.assetsDirectory, true);
  assertSamePaths(
    plan.files.map(({ path: relativePath }) => relativePath),
    copiedFiles.map(({ relativePath }) => relativePath),
    'Release asset copy differs from the reviewed file list',
  );
  for (const [index, current] of copiedFiles.entries()) {
    const planned = plan.files[index];
    if (planned?.sizeBytes !== current.sizeBytes) {
      throw new Error(`Release asset copy size changed: ${current.relativePath}`);
    }
    if ((await sha256File(current.absolutePath)) !== planned.sha256) {
      throw new Error(`Release asset copy changed after plan creation: ${current.relativePath}`);
    }
  }

  const database = await assertRegularFile(
    plan.database.localPath,
    'Prepared database',
    preparedRoot,
  );
  if (
    database.sizeBytes !== plan.database.sizeBytes ||
    (await sha256File(database.path)) !== plan.database.sha256
  ) {
    throw new Error('Prepared database changed after plan creation; recreate the release plan.');
  }
  const manifest = await assertRegularFile(plan.manifestPath, 'Prepared manifest', preparedRoot);
  if ((await sha256File(manifest.path)) !== plan.manifestSha256) {
    throw new Error('Prepared manifest changed after plan creation; recreate the release plan.');
  }
  if (hashJson(plan.site) !== plan.siteConfigSha256) {
    throw new Error('Site configuration snapshot does not match the release plan.');
  }

  if (plan.coverage.path !== null && plan.coverage.sha256 !== null) {
    const coverage = await assertRegularFile(plan.coverage.path, 'Coverage evidence');
    if ((await sha256File(coverage.path)) !== plan.coverage.sha256) {
      throw new Error('Coverage evidence changed after plan creation; recreate the release plan.');
    }
  }
  if (plan.workerEntry !== null) {
    const worker = await assertRegularFile(plan.workerEntry.path, 'Worker entry');
    if (
      worker.sizeBytes !== plan.workerEntry.sizeBytes ||
      (await hashWorkerInputs(worker.path)) !== plan.workerEntry.sha256
    ) {
      throw new Error('Worker entry changed after plan creation; recreate the release plan.');
    }
  }
  const workerConfig = await assertRegularFile(
    plan.workerConfigPath,
    'Wrangler configuration',
    plan.releaseDirectory,
  );
  if ((await sha256File(workerConfig.path)) !== plan.workerConfigSha256) {
    throw new Error(
      'Wrangler configuration changed after plan creation; recreate the release plan.',
    );
  }
}

export async function verifyRemoteDatabase(options: VerifyRemoteDatabaseOptions): Promise<void> {
  if (
    !Number.isSafeInteger(options.expectedSizeBytes) ||
    options.expectedSizeBytes < 3 ||
    options.samples.length !== 3
  ) {
    throw new Error('Database Range verification requires a valid size and three byte samples.');
  }
  const fetcher = options.fetcher ?? fetch;
  const timeoutMs = options.timeoutMs ?? 15_000;
  const commonHeaders = {
    Origin: options.origin,
    'Accept-Encoding': 'identity',
    'Cache-Control': 'no-cache, no-transform',
  };

  const head = await fetcher(options.url, {
    method: 'HEAD',
    headers: commonHeaders,
    cache: 'no-store',
    redirect: 'manual',
    signal: AbortSignal.timeout(timeoutMs),
  });
  try {
    if (head.status !== 200) throw new Error(`Database HEAD returned HTTP ${String(head.status)}.`);
    validateCors(head.headers, options.origin);
    validateUnencoded(head.headers);
    const length = parseContentLength(head.headers.get('content-length'));
    if (length !== options.expectedSizeBytes) {
      throw new Error('Database HEAD Content-Length does not match the planned file size.');
    }
    if (head.headers.get('accept-ranges')?.trim().toLowerCase() !== 'bytes') {
      throw new Error('Database HEAD response does not advertise byte ranges.');
    }
  } finally {
    await cancelBody(head);
  }

  const sorted = [...options.samples].sort((left, right) => left.offset - right.offset);
  const distinct = new Set<number>();
  for (const sample of sorted) {
    if (
      !Number.isSafeInteger(sample.offset) ||
      sample.offset < 0 ||
      sample.offset >= options.expectedSizeBytes ||
      !/^[a-f0-9]{2}$/.test(sample.hex) ||
      distinct.has(sample.offset)
    ) {
      throw new Error('Database Range verification samples are invalid.');
    }
    distinct.add(sample.offset);
    await verifySample(fetcher, options, sample, commonHeaders, timeoutMs);
  }
}

function validatePlanShape(plan: ReleasePlan): void {
  if (!isSupportedPlanVersion(plan.version)) throw new Error('Unsupported release plan version.');
  if (plan.blockers.length > 0) {
    throw new Error(`Release plan is blocked: ${plan.blockers.map(({ code }) => code).join(', ')}`);
  }
  if (
    path.resolve(plan.assetsDirectory) !==
      path.join(path.resolve(plan.releaseDirectory), 'assets') ||
    path.resolve(plan.workerConfigPath) !==
      path.join(path.resolve(plan.releaseDirectory), 'wrangler.jsonc')
  ) {
    throw new Error('Release plan contains unexpected release paths.');
  }
  if (
    !/^[a-f0-9]{64}$/.test(plan.manifestSha256) ||
    !/^[a-f0-9]{64}$/.test(plan.siteConfigSha256)
  ) {
    throw new Error('Release plan contains an invalid source digest.');
  }
  const seen = new Set<string>();
  for (const file of plan.files) {
    if (
      !safeRelativePath(file.path) ||
      seen.has(file.path) ||
      !/^[a-f0-9]{64}$/.test(file.sha256)
    ) {
      throw new Error('Release plan contains an invalid or duplicate asset path.');
    }
    seen.add(file.path);
  }
  if (plan.database.url === null || plan.database.objectPath === null) {
    throw new Error('Release plan has no immutable public database URL.');
  }
}

async function verifySample(
  fetcher: typeof fetch,
  options: VerifyRemoteDatabaseOptions,
  sample: ReleaseDatabaseSample,
  commonHeaders: Record<string, string>,
  timeoutMs: number,
): Promise<void> {
  const end = sample.offset + MAX_RANGE_BYTES - 1;
  const response = await fetcher(options.url, {
    method: 'GET',
    headers: { ...commonHeaders, Range: `bytes=${String(sample.offset)}-${String(end)}` },
    cache: 'no-store',
    redirect: 'manual',
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (response.status === 200) {
    await cancelBody(response);
    throw new Error('Database server ignored Range and returned 200; response body was cancelled.');
  }
  try {
    if (response.status !== 206)
      throw new Error(`Database Range request returned HTTP ${String(response.status)}.`);
    validateCors(response.headers, options.origin);
    validateUnencoded(response.headers);
    const expectedLength = end - sample.offset + 1;
    if (parseContentLength(response.headers.get('content-length')) !== expectedLength) {
      throw new Error('Database Range Content-Length is invalid.');
    }
    const expectedRange = `bytes ${String(sample.offset)}-${String(end)}/${String(options.expectedSizeBytes)}`;
    if (response.headers.get('content-range')?.trim() !== expectedRange) {
      throw new Error('Database Range Content-Range does not match the requested byte.');
    }
    if (response.headers.get('accept-ranges')?.trim().toLowerCase() !== 'bytes') {
      throw new Error('Database Range response does not advertise byte ranges.');
    }
    const actual = await readBoundedBody(response, expectedLength);
    if (Buffer.from(actual).toString('hex') !== sample.hex) {
      throw new Error('Database Range bytes differ from the prepared database.');
    }
  } catch (error) {
    await cancelBody(response);
    throw error;
  }
}

function validateCors(headers: Headers, origin: string): void {
  const allowedOrigin = headers.get('access-control-allow-origin')?.trim();
  if (allowedOrigin !== '*' && allowedOrigin !== origin) {
    throw new Error('Database response does not allow the configured site origin.');
  }
  const exposed = (headers.get('access-control-expose-headers') ?? '')
    .split(',')
    .map((header) => header.trim().toLowerCase());
  if (!exposed.includes('*')) {
    for (const header of CORS_EXPOSED_HEADERS) {
      if (!exposed.includes(header)) throw new Error(`Database CORS does not expose ${header}.`);
    }
  }
}

function validateUnencoded(headers: Headers): void {
  if (headers.has('content-encoding')) {
    throw new Error('Database response must not have a Content-Encoding header.');
  }
}

function parseContentLength(value: string | null): number {
  if (value === null || !/^\d+$/.test(value))
    throw new Error('Database response has no valid Content-Length.');
  const length = Number(value);
  if (!Number.isSafeInteger(length))
    throw new Error('Database Content-Length is outside the safe integer range.');
  return length;
}

async function readBoundedBody(response: Response, maximumBytes: number): Promise<Buffer> {
  if (response.body === null) throw new Error('Database Range response has no body.');
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const result: unknown = await reader.read();
      if (!isRecord(result)) throw new Error('Database Range stream returned an invalid chunk.');
      if (result['done'] === true) break;
      const chunk = result['value'];
      if (!(chunk instanceof Uint8Array)) {
        throw new Error('Database Range stream returned a non-byte chunk.');
      }
      total += chunk.byteLength;
      if (total > maximumBytes) throw new Error('Database Range response exceeded its byte limit.');
      chunks.push(chunk);
    }
  } finally {
    reader.releaseLock();
  }
  if (total !== maximumBytes) throw new Error('Database Range response body length is incorrect.');
  return Buffer.concat(
    chunks.map((chunk) => Buffer.from(chunk)),
    total,
  );
}

async function cancelBody(response: Response): Promise<void> {
  try {
    await response.body?.cancel();
  } catch {
    // Cancellation is best-effort after a response has already errored.
  }
}

function isSupportedPlanVersion(value: unknown): value is 1 {
  return value === 1;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function assertSamePaths(
  expected: readonly string[],
  actual: readonly string[],
  message: string,
): void {
  if (
    expected.length !== actual.length ||
    expected.some((value, index) => value !== actual[index])
  ) {
    throw new Error(`${message}; recreate the release plan.`);
  }
}
