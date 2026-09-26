import { spawn } from 'node:child_process';
import path from 'node:path';
import type { S3Client, S3ClientConfig } from '@aws-sdk/client-s3';
import type { Upload } from '@aws-sdk/lib-storage';
import type { Options as UploadOptions } from '@aws-sdk/lib-storage';
import type { ReleaseAdapters, ReleasePlan } from './types.js';
import { verifyPlanFreshness, verifyRemoteDatabase } from './verify.js';
import { uploadDatabaseToR2 } from './upload.js';
import { submitSitemap } from './submission.js';
import { verifyShareRoutes } from './verify-share.js';

export interface WranglerRunOptions {
  readonly cwd: string;
  readonly windowsHide: true;
}

export interface CloudflareAdapterDependencies {
  readonly env?: Readonly<Record<string, string | undefined>>;
  readonly fetcher?: typeof fetch;
  readonly createS3Client?: (config: S3ClientConfig) => S3Client;
  readonly createUpload?: (options: UploadOptions) => Pick<Upload, 'done'>;
  readonly runWrangler?: (args: readonly string[], options: WranglerRunOptions) => Promise<void>;
}

export interface CreateCloudflareAdaptersOptions {
  readonly projectRoot: string;
  readonly dependencies?: CloudflareAdapterDependencies;
}

export function createCloudflareAdapters({
  projectRoot,
  dependencies = {},
}: CreateCloudflareAdaptersOptions): ReleaseAdapters {
  const root = path.resolve(projectRoot);
  const env = dependencies.env ?? process.env;
  const fetcher = dependencies.fetcher ?? fetch;

  return {
    async uploadDatabase({ plan }): Promise<void> {
      await uploadDatabaseToR2(plan, env, dependencies);
    },
    async verifyDatabase({ plan }): Promise<void> {
      await verifyPlanFreshness(plan);
      if (plan.database.url === null)
        throw new Error('The release plan has no public database URL.');
      const origin = requireSiteOrigin(plan);
      await verifyRemoteDatabase({
        url: plan.database.url,
        expectedSizeBytes: plan.database.sizeBytes,
        origin,
        samples: plan.database.samples,
        fetcher,
      });
    },
    async publishSite({ plan }): Promise<void> {
      await verifyPlanFreshness(plan);
      const args = ['exec', 'wrangler', 'deploy', '--config', plan.workerConfigPath];
      await (dependencies.runWrangler ?? runWrangler)(args, {
        cwd: root,
        windowsHide: true,
      });
    },
    async verifySite({ plan }): Promise<void> {
      await verifySite(plan, fetcher);
    },
    async submitSitemap({ plan }) {
      return submitSitemap(plan, env, fetcher);
    },
  };
}

function requireSiteOrigin(plan: ReleasePlan): string {
  if (plan.site.origin === null) throw new Error('The release plan has no formal site origin.');
  let origin: URL;
  try {
    origin = new URL(plan.site.origin);
  } catch {
    throw new Error('The release plan has an invalid formal site origin.');
  }
  if (
    origin.protocol !== 'https:' ||
    origin.username.length > 0 ||
    origin.password.length > 0 ||
    origin.pathname !== '/' ||
    origin.search.length > 0 ||
    origin.hash.length > 0
  ) {
    throw new Error('The release plan has an invalid formal site origin.');
  }
  return origin.origin;
}

async function verifySite(plan: ReleasePlan, fetcher: typeof fetch): Promise<void> {
  const origin = new URL(requireSiteOrigin(plan));
  const product = plan.files.find(({ path: filePath }) =>
    /^products\/[^/]+\/index\.html$/.test(filePath),
  );
  if (product === undefined) throw new Error('The release contains no product page to verify.');

  const productDirectory = product.path.slice(0, -'/index.html'.length);
  const productUrl = new URL(`/${productDirectory}/`, origin);
  const notFoundUrl = new URL(`/_wiki-forge-release-probe-${plan.site.id}/`, origin);

  await verifyHtmlPage(fetcher, new URL('/', origin), 200, plan.site.name);
  await verifyHtmlPage(fetcher, productUrl, 200, plan.site.name);
  await verifyHtmlPage(fetcher, notFoundUrl, 404);
  await verifyShareRoutes(plan, origin, fetcher);
}

async function verifyHtmlPage(
  fetcher: typeof fetch,
  url: URL,
  expectedStatus: number,
  siteName?: string,
): Promise<void> {
  let response: Response;
  try {
    response = await fetcher(url, {
      method: 'GET',
      headers: { Accept: 'text/html' },
      cache: 'no-store',
      redirect: 'manual',
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new Error(`Site verification request failed for ${url.pathname}.`);
  }

  if (response.status !== expectedStatus) {
    await cancelResponseBody(response);
    throw new Error(
      `Site verification expected HTTP ${String(expectedStatus)} for ${url.pathname}.`,
    );
  }
  if (!(response.headers.get('content-type') ?? '').toLowerCase().includes('text/html')) {
    await cancelResponseBody(response);
    throw new Error(`Site verification did not receive HTML for ${url.pathname}.`);
  }

  const html = (await readHtmlPrefix(response, 96 * 1024)).toLowerCase();
  if (!html.includes('<!doctype html') || !html.includes('<html')) {
    throw new Error(`Site verification found no HTML document marker for ${url.pathname}.`);
  }
  if (siteName !== undefined) {
    const escapedName = escapeHtml(siteName).toLowerCase();
    if (!html.includes(escapedName) && !html.includes(siteName.toLowerCase())) {
      throw new Error(`Site verification found no site identity marker for ${url.pathname}.`);
    }
  }
}

async function readHtmlPrefix(response: Response, maximumBytes: number): Promise<string> {
  if (response.body === null) throw new Error('Site verification response has no body.');
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (total < maximumBytes) {
      const result = await reader.read();
      if (result.done) break;
      const value: unknown = result.value;
      if (!(value instanceof Uint8Array)) {
        throw new Error('Site verification response contained a non-byte stream chunk.');
      }
      const remaining = maximumBytes - total;
      const chunk = value.subarray(0, remaining);
      chunks.push(chunk);
      total += chunk.byteLength;
      if (chunk.byteLength < value.byteLength) {
        await reader.cancel();
        break;
      }
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(
    chunks.map((chunk) => Buffer.from(chunk)),
    total,
  ).toString('utf8');
}

async function cancelResponseBody(response: Response): Promise<void> {
  try {
    await response.body?.cancel();
  } catch {
    // Cancellation is best-effort after a response has already errored.
  }
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function runWrangler(args: readonly string[], options: WranglerRunOptions): Promise<void> {
  return new Promise((resolve, reject) => {
    let child: ReturnType<typeof spawn>;
    try {
      child = spawn('pnpm', [...args], {
        cwd: options.cwd,
        windowsHide: options.windowsHide,
        shell: false,
        stdio: 'ignore',
      });
    } catch {
      reject(new Error('Wrangler deploy could not be started.'));
      return;
    }

    child.once('error', () => {
      reject(new Error('Wrangler deploy could not be started.'));
    });
    child.once('close', (code) => {
      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`Wrangler deploy failed with exit code ${String(code)}.`));
      }
    });
  });
}

export type { ReleasePlan };
