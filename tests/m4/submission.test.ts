import { describe, expect, it } from 'vitest';
import type { SiteConfig } from '../../packages/catalog/src/types.js';
import { submitSitemap } from '../../packages/build/src/release/submission.js';
import type { ReleasePlan } from '../../packages/build/src/release/types.js';

const SITE: SiteConfig = {
  id: 'submission-test',
  name: 'Submission Test Catalog',
  locale: 'en-US',
  origin: 'https://catalog.example.test',
  contactEmail: 'owner@example.test',
  accentColor: '#2454B8',
  adsEnabled: false,
};

const BASE_PLAN: ReleasePlan = {
  version: 1,
  generatedAt: '2026-09-27T00:00:00.000Z',
  site: SITE,
  preparedDirectory: '/tmp/prepared',
  sourceDirectory: '/tmp/source',
  releaseDirectory: '/tmp/release',
  assetsDirectory: '/tmp/assets',
  manifestPath: '/tmp/prepared/manifest.json',
  manifestSha256: 'manifest-sha256',
  siteConfigSha256: 'site-config-sha256',
  coverage: {
    path: null,
    sha256: null,
    status: 'missing',
    checkedAt: null,
    scope: null,
    evidenceUrls: [],
  },
  files: [],
  database: {
    localPath: '/tmp/prepared/catalog.sqlite',
    sizeBytes: 0,
    sha256: 'database-sha256',
    objectPath: null,
    url: null,
    samples: [],
  },
  workerEntry: null,
  workerConfigPath: '/tmp/release/wrangler.jsonc',
  workerConfigSha256: 'worker-config-sha256',
  sitemap: {
    paths: ['sitemap.xml'],
    submissionUrls: ['https://catalog.example.test/sitemap.xml'],
  },
  blockers: [],
};

function planWithSitemaps(submissionUrls: readonly string[]): ReleasePlan {
  return {
    ...BASE_PLAN,
    sitemap: { paths: [...submissionUrls], submissionUrls },
  };
}

interface FetchProbe {
  readonly calls: Request[];
  readonly fetcher: typeof fetch;
}

function fetchProbe(statuses: readonly number[]): FetchProbe {
  const calls: Request[] = [];
  let callIndex = 0;
  const fetcher: typeof fetch = (input, init) => {
    calls.push(new Request(input, init));
    const status = statuses[callIndex];
    callIndex += 1;
    if (status === undefined) throw new Error('Unexpected sitemap request');
    return Promise.resolve(new Response(null, { status }));
  };
  return { calls, fetcher };
}

describe('M4 sitemap submission', () => {
  it('returns not-submitted without an authorization channel or network request', async () => {
    const probe = fetchProbe([]);

    await expect(
      submitSitemap(
        planWithSitemaps(['https://catalog.example.test/sitemap.xml']),
        {},
        probe.fetcher,
      ),
    ).resolves.toMatchObject({
      status: 'not-submitted',
      channels: [],
    });
    expect(probe.calls).toHaveLength(0);
  });

  it.each([
    { GOOGLE_ACCESS_TOKEN: 'token' },
    { SEARCH_CONSOLE_SITE_URL: 'sc-domain:catalog.example.test' },
  ])('rejects incomplete Google authorization: %o', async (env) => {
    const probe = fetchProbe([]);

    await expect(
      submitSitemap(
        planWithSitemaps(['https://catalog.example.test/sitemap.xml']),
        env,
        probe.fetcher,
      ),
    ).rejects.toThrow(/authorization is incomplete/i);
    expect(probe.calls).toHaveLength(0);
  });

  it('rejects an HTTP 500 response from Google Search Console', async () => {
    const probe = fetchProbe([500]);

    await expect(
      submitSitemap(
        planWithSitemaps(['https://catalog.example.test/sitemap.xml']),
        {
          GOOGLE_ACCESS_TOKEN: 'token',
          SEARCH_CONSOLE_SITE_URL: 'sc-domain:catalog.example.test',
        },
        probe.fetcher,
      ),
    ).rejects.toThrow(/HTTP 500/);
    expect(probe.calls).toHaveLength(1);
    expect(probe.calls[0]?.method).toBe('PUT');
    expect(probe.calls[0]?.headers.get('authorization')).toBe('Bearer token');
  });

  it('attempts both sitemaps and rejects when one submission fails', async () => {
    const urls = [
      'https://catalog.example.test/sitemap.xml',
      'https://catalog.example.test/sitemap-2.xml',
    ];
    const probe = fetchProbe([200, 500]);

    await expect(
      submitSitemap(
        planWithSitemaps(urls),
        {
          GOOGLE_ACCESS_TOKEN: 'token',
          SEARCH_CONSOLE_SITE_URL: 'sc-domain:catalog.example.test',
        },
        probe.fetcher,
      ),
    ).rejects.toThrow(/HTTP 500/);
    expect(probe.calls).toHaveLength(2);
    expect(probe.calls.map((request) => request.url)).toEqual(
      urls.map(
        (url) =>
          `https://www.googleapis.com/webmasters/v3/sites/sc-domain%3Acatalog.example.test/sitemaps/${encodeURIComponent(url)}`,
      ),
    );
  });

  it('reports submitted when every configured sitemap succeeds', async () => {
    const probe = fetchProbe([200, 200]);
    const result = await submitSitemap(
      planWithSitemaps([
        'https://catalog.example.test/sitemap.xml',
        'https://catalog.example.test/sitemap-2.xml',
      ]),
      {
        GOOGLE_ACCESS_TOKEN: 'token',
        SEARCH_CONSOLE_SITE_URL: 'sc-domain:catalog.example.test',
      },
      probe.fetcher,
    );

    expect(result).toEqual({ status: 'submitted', channels: ['google-search-console'] });
    expect(probe.calls).toHaveLength(2);
  });
});
