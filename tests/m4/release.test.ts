import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import type { SiteConfig } from '../../packages/catalog/src/types.js';
import { createReleasePlan } from '../../packages/build/src/release/plan.js';
import { verifyPlanFreshness } from '../../packages/build/src/release/verify.js';
import type { ReleaseAdapters, ReleasePlan } from '../../packages/build/src/release/types.js';

interface ReleaseFixture {
  readonly root: string;
  readonly outputDirectory: string;
  readonly preparedDirectory: string;
  readonly releaseDirectory: string;
  readonly databasePath: string;
  readonly workerEntryPath: string;
  readonly workerDependencyPath: string;
  readonly coveragePath: string;
  readonly site: SiteConfig;
  readonly databaseUrl: string;
}

interface FixtureOptions {
  readonly origin?: string | null;
  readonly coverage?: boolean;
  readonly manifestRemote?: boolean;
  readonly sitemapIndex?: boolean;
}

const DATABASE_BYTES = Buffer.from('release-database-fixture-contents');

async function makeFixture(options: FixtureOptions = {}): Promise<ReleaseFixture> {
  const root = await mkdtemp(path.join(tmpdir(), 'wiki-forge-m4-release-'));
  const outputDirectory = path.join(root, 'site');
  const preparedDirectory = path.join(root, 'prepared');
  const releaseDirectory = path.join(root, 'release');
  const databaseBaseUrl = 'https://database.example.test';
  const site: SiteConfig = {
    id: 'm4-test',
    name: 'M4 Test Catalog',
    locale: 'en-US',
    origin: options.origin === undefined ? 'https://catalog.example.test' : options.origin,
    contactEmail: 'owner@example.test',
    accentColor: '#2454B8',
    adsEnabled: false,
    databaseBaseUrl,
    deployment: {
      workerName: 'm4-test',
      bucket: 'm4-test-bucket',
      objectPrefix: 'catalogs',
    },
  };
  const digest = createHash('sha256').update(DATABASE_BYTES).digest('hex');
  const databaseName = `catalog-${digest}.sqlite`;
  const databaseUrl = `${databaseBaseUrl}/catalogs/${site.id}/${databaseName}`;
  const databasePath = path.join(preparedDirectory, 'public', 'data', databaseName);
  const workerEntryPath = path.join(root, 'share-worker.js');
  const workerDependencyPath = path.join(root, 'worker-helper.js');
  const coveragePath = path.join(root, 'coverage.json');

  await mkdir(path.dirname(databasePath), { recursive: true });
  await mkdir(outputDirectory, { recursive: true });
  await mkdir(releaseDirectory, { recursive: true });
  await writeFile(databasePath, DATABASE_BYTES);
  await writeFile(
    path.join(preparedDirectory, 'manifest.json'),
    `${JSON.stringify({
      schemaVersion: 1,
      site,
      databaseUrl: options.manifestRemote ? databaseUrl : `/data/${databaseName}`,
    })}\n`,
  );
  await writeFile(
    path.join(outputDirectory, 'index.html'),
    `<html><body>${databaseUrl}</body></html>\n`,
  );
  if (options.sitemapIndex) {
    await mkdir(path.join(outputDirectory, 'nested'), { recursive: true });
    await writeFile(
      path.join(outputDirectory, 'sitemap.xml'),
      '<sitemapindex><sitemap><loc>https://catalog.example.test/nested/sitemap-1.xml</loc></sitemap></sitemapindex>\n',
    );
    await writeFile(
      path.join(outputDirectory, 'nested', 'sitemap-1.xml'),
      '<urlset><url><loc>https://catalog.example.test/</loc></url></urlset>\n',
    );
  } else {
    await writeFile(
      path.join(outputDirectory, 'sitemap.xml'),
      '<urlset><url><loc>https://catalog.example.test/</loc></url></urlset>\n',
    );
  }
  await writeFile(
    outputDirectory + '/robots.txt',
    `Sitemap: https://catalog.example.test/sitemap.xml\n`,
  );
  await mkdir(path.join(outputDirectory, 'backups'), { recursive: true });
  await mkdir(path.join(outputDirectory, 'logs'), { recursive: true });
  await mkdir(path.join(outputDirectory, 'data'), { recursive: true });
  await writeFile(path.join(outputDirectory, 'manifest.json'), '{}\n');
  await writeFile(path.join(outputDirectory, 'backups', 'old.json'), '{}\n');
  await writeFile(path.join(outputDirectory, 'logs', 'build.log'), 'private log\n');
  await writeFile(path.join(outputDirectory, 'data', 'catalog.sqlite'), 'private database\n');
  await writeFile(workerDependencyPath, 'export const workerHelper = true;\n');
  await writeFile(workerEntryPath, "import './worker-helper.js';\nexport default {};\n");
  if (options.coverage !== false) {
    await writeFile(
      coveragePath,
      `${JSON.stringify({
        status: 'complete',
        checkedAt: '2026-09-27T00:00:00.000Z',
        scope: 'M4 release fixture',
        evidenceUrls: ['https://evidence.example.test/catalog'],
      })}\n`,
    );
  }

  return {
    root,
    outputDirectory,
    preparedDirectory,
    releaseDirectory,
    databasePath,
    workerEntryPath,
    workerDependencyPath,
    coveragePath,
    site,
    databaseUrl,
  };
}

async function withFixture<T>(
  options: FixtureOptions,
  callback: (fixture: ReleaseFixture) => Promise<T>,
): Promise<T> {
  const fixture = await makeFixture(options);
  try {
    return await callback(fixture);
  } finally {
    await rm(fixture.root, { recursive: true, force: true });
  }
}

async function createPlan(fixture: ReleaseFixture): Promise<ReleasePlan> {
  return createReleasePlan({
    site: fixture.site,
    preparedDirectory: fixture.preparedDirectory,
    outputDirectory: fixture.outputDirectory,
    releaseDirectory: fixture.releaseDirectory,
    coveragePath: fixture.coveragePath,
    workerEntryPath: fixture.workerEntryPath,
  });
}

function adapters(events: string[], failure?: string): ReleaseAdapters {
  const stage = (name: string) => (): Promise<void> => {
    events.push(name);
    if (failure === name) return Promise.reject(new Error(`${name} failed`));
    return Promise.resolve();
  };
  return {
    uploadDatabase: stage('uploadDatabase'),
    verifyDatabase: stage('verifyDatabase'),
    publishSite: stage('publishSite'),
    verifySite: stage('verifySite'),
    submitSitemap: () => {
      events.push('submitSitemap');
      if (failure === 'submitSitemap') return Promise.reject(new Error('submitSitemap failed'));
      return Promise.resolve({
        status: 'not-submitted' as const,
        channels: [],
        reason: 'No authorization in test',
      });
    },
  };
}

describe('M4 release plan', () => {
  it('excludes sensitive files and records the exact immutable database URL', async () => {
    await withFixture({}, async (fixture) => {
      const plan = await createPlan(fixture);
      expect(plan.blockers).toEqual([]);
      expect(plan.database.url).toBe(fixture.databaseUrl);
      expect(plan.database.objectPath).toBe(
        `catalogs/${fixture.site.id}/${path.basename(plan.database.localPath)}`,
      );
      expect(plan.files.map(({ path: relativePath }) => relativePath)).toEqual([
        'index.html',
        'robots.txt',
        'sitemap.xml',
      ]);
    });
  });

  it('replaces generated assets when a release plan is rebuilt', async () => {
    await withFixture({}, async (fixture) => {
      await writeFile(path.join(fixture.outputDirectory, 'old.js'), 'old asset\n');
      const firstPlan = await createPlan(fixture);
      expect(firstPlan.files.map(({ path: relativePath }) => relativePath)).toContain('old.js');

      await rm(path.join(fixture.outputDirectory, 'old.js'));
      await writeFile(path.join(fixture.outputDirectory, 'new.js'), 'new asset\n');
      const rebuiltPlan = await createPlan(fixture);
      const rebuiltPaths = rebuiltPlan.files.map(({ path: relativePath }) => relativePath);

      expect(rebuiltPaths).toContain('new.js');
      expect(rebuiltPaths).not.toContain('old.js');
      await expect(verifyPlanFreshness(rebuiltPlan)).resolves.toBeUndefined();
    });
  });

  it('reports missing origin and coverage evidence as blockers', async () => {
    await withFixture({ origin: null, coverage: false }, async (fixture) => {
      const plan = await createReleasePlan({
        site: fixture.site,
        preparedDirectory: fixture.preparedDirectory,
        outputDirectory: fixture.outputDirectory,
        releaseDirectory: fixture.releaseDirectory,
        coveragePath: fixture.coveragePath,
        workerEntryPath: fixture.workerEntryPath,
      });
      expect(plan.blockers.map(({ code }) => code)).toEqual(
        expect.arrayContaining(['SITE_ORIGIN_MISSING', 'COVERAGE_EVIDENCE_MISSING']),
      );
    });
  });

  it('accepts an absolute database URL already written into the prepared manifest', async () => {
    await withFixture({ manifestRemote: true }, async (fixture) => {
      const plan = await createPlan(fixture);
      expect(plan.database.url).toBe(fixture.databaseUrl);
      expect(plan.blockers).not.toEqual(
        expect.arrayContaining([
          expect.objectContaining({ code: 'PREPARED_DATABASE_DIGEST_MISMATCH' }),
        ]),
      );
    });
  });

  it('accepts sitemap index children using normalized relative asset paths', async () => {
    await withFixture({ sitemapIndex: true }, async (fixture) => {
      const plan = await createPlan(fixture);
      expect(plan.sitemap.submissionUrls).toEqual(['https://catalog.example.test/sitemap.xml']);
      expect(plan.blockers).not.toEqual(
        expect.arrayContaining([
          expect.objectContaining({ code: 'SITEMAP_INDEX_TARGET_MISSING' }),
          expect.objectContaining({ code: 'SITEMAP_INDEX_AMBIGUOUS' }),
        ]),
      );
    });
  });

  it.each(['asset', 'database', 'config'] as const)(
    'rejects a stale %s before execution',
    async (staleKind) => {
      await withFixture({}, async (fixture) => {
        const plan = await createPlan(fixture);
        if (staleKind === 'asset') {
          await writeFile(path.join(fixture.outputDirectory, 'index.html'), 'changed\n');
        } else if (staleKind === 'database') {
          await writeFile(fixture.databasePath, Buffer.from('changed database'));
        } else {
          await writeFile(plan.workerConfigPath, '{}\n');
        }
        await expect(verifyPlanFreshness(plan)).rejects.toThrow(
          staleKind === 'asset'
            ? /Built site asset/
            : staleKind === 'database'
              ? /Prepared database changed/
              : /Wrangler configuration changed/,
        );
      });
    },
  );

  it('rejects a stale local dependency imported by the Worker entry', async () => {
    await withFixture({}, async (fixture) => {
      const plan = await createPlan(fixture);
      await writeFile(fixture.workerDependencyPath, 'export const workerHelper = false;\n');
      await expect(verifyPlanFreshness(plan)).rejects.toThrow();
    });
  });

  it('executes adapters in order and completes only after sitemap submission', async () => {
    await withFixture({}, async (fixture) => {
      const plan = await createPlan(fixture);
      const events: string[] = [];
      const { executeReleasePlan: execute } =
        await import('../../packages/build/src/release/index.js');
      const result = await execute(plan, adapters(events));
      expect(result.status).toBe('complete');
      expect(events).toEqual([
        'uploadDatabase',
        'verifyDatabase',
        'publishSite',
        'verifySite',
        'submitSitemap',
      ]);
    });
  });

  it.each(['uploadDatabase', 'verifyDatabase', 'publishSite'] as const)(
    'stops publishing when %s fails',
    async (failure) => {
      await withFixture({}, async (fixture) => {
        const plan = await createPlan(fixture);
        const events: string[] = [];
        const { executeReleasePlan: execute } =
          await import('../../packages/build/src/release/index.js');
        await expect(execute(plan, adapters(events, failure))).rejects.toThrow(failure);
        const failureIndex = ['uploadDatabase', 'verifyDatabase', 'publishSite'].indexOf(failure);
        expect(events).toEqual(
          ['uploadDatabase', 'verifyDatabase', 'publishSite'].slice(0, failureIndex + 1),
        );
        expect(events).not.toContain('verifySite');
        expect(events).not.toContain('submitSitemap');
      });
    },
  );
});
