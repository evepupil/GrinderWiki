import { createHash } from 'node:crypto';
import { lstat, readFile, realpath } from 'node:fs/promises';
import path from 'node:path';
import type { ReleasePlan, SitemapSubmissionResult } from './types.js';

const INDEXNOW_BATCH_SIZE = 10_000;
const INDEXNOW_KEY_PATTERN = /^[A-Za-z0-9-]{8,128}$/;

export async function submitSitemap(
  plan: ReleasePlan,
  env: Readonly<Record<string, string | undefined>>,
  fetcher: typeof fetch,
): Promise<SitemapSubmissionResult> {
  const channels: string[] = [];
  const failures: string[] = [];
  const googleToken = env['GOOGLE_ACCESS_TOKEN'];
  const searchConsoleSiteUrl = env['SEARCH_CONSOLE_SITE_URL'];
  const googleConfigured = googleToken !== undefined || searchConsoleSiteUrl !== undefined;

  if (googleConfigured && googleToken && searchConsoleSiteUrl) {
    if (plan.sitemap.submissionUrls.length === 0) {
      failures.push('Google Search Console has no sitemap URL to submit.');
    } else {
      let googleSucceeded = false;
      for (const sitemapUrl of plan.sitemap.submissionUrls) {
        const endpoint = new URL(
          `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(searchConsoleSiteUrl)}/sitemaps/${encodeURIComponent(sitemapUrl)}`,
        );
        const status = await requestStatus(fetcher, endpoint, {
          method: 'PUT',
          headers: { Authorization: `Bearer ${googleToken}` },
        });
        if (status === 200) {
          googleSucceeded = true;
        } else {
          failures.push(
            status === null
              ? 'Google Search Console sitemap submission failed.'
              : `Google Search Console sitemap submission returned HTTP ${String(status)}.`,
          );
        }
      }
      if (googleSucceeded) channels.push('google-search-console');
    }
  } else if (googleConfigured) {
    failures.push('Google Search Console authorization is incomplete.');
  }

  const indexNowKey = env['INDEXNOW_KEY'];
  const indexNowConfigured = typeof indexNowKey === 'string' && indexNowKey.length > 0;
  if (typeof indexNowKey === 'string' && indexNowKey.length > 0) {
    const origin = parseOrigin(plan.site.origin);
    if (origin === null || !INDEXNOW_KEY_PATTERN.test(indexNowKey)) {
      failures.push('IndexNow configuration is invalid.');
    } else if (!(await hasIndexNowProof(plan, indexNowKey))) {
      failures.push('IndexNow proof file is missing or invalid; no URL was submitted.');
    } else {
      const urls = pageUrls(plan, origin);
      if (urls.length === 0) {
        failures.push('IndexNow has no static page URLs to submit.');
      } else {
        let indexNowSucceeded = true;
        for (let offset = 0; offset < urls.length; offset += INDEXNOW_BATCH_SIZE) {
          const urlList = urls.slice(offset, offset + INDEXNOW_BATCH_SIZE);
          const status = await requestStatus(
            fetcher,
            new URL('https://api.indexnow.org/indexnow'),
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                host: origin.host,
                key: indexNowKey,
                keyLocation: new URL(`/${indexNowKey}.txt`, origin).href,
                urlList,
              }),
            },
          );
          if (status !== 200 && status !== 202) {
            indexNowSucceeded = false;
            failures.push(
              status === null
                ? 'IndexNow URL submission failed.'
                : `IndexNow URL submission returned HTTP ${String(status)}.`,
            );
          }
        }
        if (indexNowSucceeded) channels.push('indexnow');
      }
    }
  }

  if (failures.length > 0) {
    throw new Error(failures.join(' '));
  }
  if (channels.length === 0 && !googleConfigured && !indexNowConfigured) {
    failures.push('No authorized sitemap submission channel is configured.');
  }
  return {
    status: channels.length > 0 ? 'submitted' : 'not-submitted',
    channels,
    ...(failures.length === 0 ? {} : { reason: failures.join(' ') }),
  };
}

async function requestStatus(
  fetcher: typeof fetch,
  url: URL,
  init: RequestInit,
): Promise<number | null> {
  let response: Response;
  try {
    response = await fetcher(url, {
      ...init,
      cache: 'no-store',
      redirect: 'manual',
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    return null;
  }
  const status = response.status;
  try {
    await response.body?.cancel();
  } catch {
    // Submission is judged by the HTTP status; the response body is never consumed.
  }
  return status;
}

async function hasIndexNowProof(plan: ReleasePlan, key: string): Promise<boolean> {
  const relativePath = `${key}.txt`;
  const planned = plan.files.find(({ path: filePath }) => filePath === relativePath);
  if (planned === undefined || planned.sizeBytes > 256) return false;

  const proofPath = path.join(plan.assetsDirectory, relativePath);
  try {
    const info = await lstat(proofPath);
    if (info.isSymbolicLink() || !info.isFile() || info.size > 256) return false;
    const rootPath = await realpath(plan.assetsDirectory);
    const realProofPath = await realpath(proofPath);
    const relativeRealPath = path.relative(rootPath, realProofPath);
    if (relativeRealPath.startsWith('..') || path.isAbsolute(relativeRealPath)) return false;
    const proof = await readFile(realProofPath);
    if (createHash('sha256').update(proof).digest('hex') !== planned.sha256) return false;
    return proof.toString('utf8').trim() === key;
  } catch {
    return false;
  }
}

function pageUrls(plan: ReleasePlan, origin: URL): string[] {
  const pages = new Set<string>();
  for (const asset of plan.files) {
    if (!asset.path.endsWith('/index.html') && asset.path !== 'index.html') continue;
    const segments = asset.path.split('/');
    if (
      segments.some(
        (segment) =>
          segment === '' || segment === '.' || segment === '..' || segment.includes('\\'),
      )
    ) {
      continue;
    }
    const routeSegments = segments.slice(0, -1).map(encodePathSegment);
    const route = routeSegments.length === 0 ? '/' : `/${routeSegments.join('/')}/`;
    pages.add(new URL(route, origin).href);
  }
  return [...pages];
}

function encodePathSegment(segment: string): string {
  try {
    return encodeURIComponent(decodeURIComponent(segment));
  } catch {
    return encodeURIComponent(segment);
  }
}

function parseOrigin(value: string | null): URL | null {
  if (value === null) return null;
  try {
    const url = new URL(value);
    if (
      url.protocol !== 'https:' ||
      url.username.length > 0 ||
      url.password.length > 0 ||
      url.pathname !== '/' ||
      url.search.length > 0 ||
      url.hash.length > 0
    ) {
      return null;
    }
    return url;
  } catch {
    return null;
  }
}
