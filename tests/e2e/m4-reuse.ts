import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { chromium, expect, type Browser } from '@playwright/test';
import { buildPreparedSite } from '../../apps/cli/src/commands/build.js';
import { runInit } from '../../apps/cli/src/commands/init.js';
import { openCatalog } from '../../packages/storage/src/index.js';
import { startBuiltSiteServer, type BuiltSiteServer } from './serve-built-site.js';
import { captureScreenshot, withPage } from './probe-support.js';
import { createReport, recordCheck, recordFailure, writeReport } from './report.js';
import {
  CALIPER_CATEGORY,
  caliperProduct,
  caliperSite,
  writeCaliperImage,
} from '../m4/reuse-fixture.js';

interface BuiltCaliperSite {
  readonly id: string;
  readonly site: ReturnType<typeof caliperSite>;
  readonly products: readonly ReturnType<typeof caliperProduct>[];
  readonly preparedDirectory: string;
  readonly siteDirectory: string;
  readonly server: BuiltSiteServer;
}

const PROJECT_ROOT = path.resolve(process.cwd());
const OUTPUT_ROOT = path.resolve(PROJECT_ROOT, 'artifacts', 'm4-reuse');
const buildRequire = createRequire(new URL('../../packages/build/package.json', import.meta.url));
const sharp = buildRequire('sharp') as (input: string) => {
  metadata: () => Promise<{ readonly width?: number; readonly height?: number }>;
};

function siteOrigin(site: ReturnType<typeof caliperSite>): string {
  if (site.origin === null) throw new Error('Synthetic site origin is required');
  return site.origin;
}

async function createCaliperSite(
  tempRoot: string,
  id: string,
  name: string,
  origin: string,
  accentColor: string,
  brand: string,
  values: readonly [
    {
      readonly slug: string;
      readonly model: string;
      readonly range: number;
      readonly length: number;
      readonly width: number;
      readonly weight: number;
      readonly accuracy: number;
      readonly type: 'digital' | 'vernier';
    },
    {
      readonly slug: string;
      readonly model: string;
      readonly range: number;
      readonly length: number;
      readonly width: number;
      readonly weight: number;
      readonly accuracy: number;
      readonly type: 'digital' | 'vernier';
    },
  ],
): Promise<BuiltCaliperSite> {
  const categoryPath = path.join(tempRoot, `${id}-category.json`);
  await writeFile(categoryPath, `${JSON.stringify(CALIPER_CATEGORY, null, 2)}\n`, 'utf8');
  const site = caliperSite(id, name, origin, accentColor);
  await runInit({ projectRoot: tempRoot, siteId: id, name, categoryPath });

  const siteDirectory = path.join(tempRoot, 'sites', id);
  await writeFile(
    path.join(siteDirectory, 'site.json'),
    `${JSON.stringify(site, null, 2)}\n`,
    'utf8',
  );
  const products = values.map(({ slug, model, ...productValues }) =>
    caliperProduct(site, slug, brand, model, productValues),
  );
  for (const product of products) writeCaliperImage(siteDirectory, product.slug);
  const store = openCatalog(path.join(siteDirectory, 'catalog.sqlite'), id);
  try {
    for (const product of products)
      await store.saveProduct(product, CALIPER_CATEGORY, siteDirectory);
  } finally {
    store.close();
  }

  const outputDirectory = path.join(OUTPUT_ROOT, id, 'site');
  const preparedDirectory = path.join(OUTPUT_ROOT, id, 'prepared');
  const sourceStore = openCatalog(path.join(siteDirectory, 'catalog.sqlite'), id, {
    readonly: true,
  });
  let storedProducts;
  try {
    storedProducts = sourceStore.readProducts();
  } finally {
    sourceStore.close();
  }
  await buildPreparedSite({
    projectRoot: PROJECT_ROOT,
    site,
    category: CALIPER_CATEGORY,
    products: storedProducts,
    preparedDirectory,
    outputDirectory,
  });
  return {
    id,
    site,
    products,
    preparedDirectory,
    siteDirectory: outputDirectory,
    server: await startBuiltSiteServer(outputDirectory),
  };
}

async function htmlFiles(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const target = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...(await htmlFiles(target)));
    else if (entry.isFile() && entry.name.endsWith('.html')) files.push(target);
  }
  return files;
}

async function assertBuiltSiteIsolation(
  site: BuiltCaliperSite,
  other: BuiltCaliperSite,
): Promise<void> {
  const files = await htmlFiles(site.siteDirectory);
  assert.ok(files.length > 0, `${site.id} must generate HTML files`);
  const combined = (await Promise.all(files.map((file) => readFile(file, 'utf8')))).join('\n');
  assert.ok(
    combined.includes(siteOrigin(site.site)),
    `${site.id} pages must use their own canonical origin`,
  );
  assert.ok(
    !combined.includes(siteOrigin(other.site)),
    `${site.id} pages must not contain the other origin`,
  );
  assert.ok(!/\bgrinders?\b|coffee/i.test(combined), `${site.id} must not contain grinder copy`);
  for (const product of site.products) {
    assert.ok(combined.includes(product.model), `${site.id} must contain ${product.model}`);
  }

  const sitemap = await readFile(path.join(site.siteDirectory, 'sitemap.xml'), 'utf8');
  const robots = await readFile(path.join(site.siteDirectory, 'robots.txt'), 'utf8');
  const llms = await readFile(path.join(site.siteDirectory, 'llms.txt'), 'utf8');
  assert.ok(sitemap.includes(siteOrigin(site.site)));
  assert.ok(robots.includes(siteOrigin(site.site)));
  assert.ok(llms.includes(site.site.name));
  assert.ok(!sitemap.includes(siteOrigin(other.site)));
  assert.ok(!llms.includes(other.site.name));

  for (const product of site.products) {
    const sharePath = path.join(site.siteDirectory, 'share', 'products', `${product.slug}.png`);
    const image = await sharp(sharePath).metadata();
    assert.equal(image.width, 1200, `${product.slug} share image width`);
    assert.equal(image.height, 630, `${product.slug} share image height`);
  }
}

async function main(): Promise<void> {
  const report = {
    ...createReport({
      preparedDirectory: path.join(OUTPUT_ROOT, '*', 'prepared'),
      siteDirectory: path.join(OUTPUT_ROOT, '*', 'site'),
      outputDirectory: OUTPUT_ROOT,
    }),
    title: 'M4 multi-site reuse acceptance',
  };
  let browser: Browser | undefined;
  let alpha: BuiltCaliperSite | undefined;
  let beta: BuiltCaliperSite | undefined;
  const tempRoot = await mkdtemp(path.join(os.tmpdir(), 'wiki-forge-m4-reuse-'));

  try {
    await rm(OUTPUT_ROOT, { recursive: true, force: true });
    await mkdir(OUTPUT_ROOT, { recursive: true });
    alpha = await createCaliperSite(
      tempRoot,
      'alpha-calipers',
      'Alpha Caliper Lab',
      'https://alpha.calipers.example.test',
      '#2454B8',
      'Alpha Instruments',
      [
        {
          slug: 'alpha-150',
          model: 'Alpha 150',
          range: 150,
          length: 235,
          width: 78,
          weight: 410,
          accuracy: 0.02,
          type: 'digital',
        },
        {
          slug: 'alpha-200',
          model: 'Alpha 200',
          range: 200,
          length: 285,
          width: 82,
          weight: 470,
          accuracy: 0.03,
          type: 'digital',
        },
      ],
    );
    beta = await createCaliperSite(
      tempRoot,
      'beta-calipers',
      'Beta Measure Lab',
      'https://beta.calipers.example.test',
      '#18745F',
      'Beta Metrology',
      [
        {
          slug: 'beta-150',
          model: 'Beta 150',
          range: 150,
          length: 240,
          width: 76,
          weight: 390,
          accuracy: 0.02,
          type: 'vernier',
        },
        {
          slug: 'beta-300',
          model: 'Beta 300',
          range: 300,
          length: 360,
          width: 90,
          weight: 620,
          accuracy: 0.04,
          type: 'vernier',
        },
      ],
    );

    const alphaSite = alpha;
    const betaSite = beta;
    await recordCheck(
      report,
      'm4-two-sites-isolate-built-content',
      'Two synthetic Calipers sites build independently with isolated product data, domains, nouns, sitemaps, robots, llms, and share images',
      async () => {
        await assertBuiltSiteIsolation(alphaSite, betaSite);
        await assertBuiltSiteIsolation(betaSite, alphaSite);
        const alphaManifest = JSON.parse(
          await readFile(path.join(alphaSite.preparedDirectory, 'manifest.json'), 'utf8'),
        ) as { site: { id: string; name: string }; databaseUrl: string };
        const betaManifest = JSON.parse(
          await readFile(path.join(betaSite.preparedDirectory, 'manifest.json'), 'utf8'),
        ) as { site: { id: string; name: string }; databaseUrl: string };
        assert.equal(alphaManifest.site.id, alphaSite.id);
        assert.equal(betaManifest.site.id, betaSite.id);
        assert.notEqual(alphaManifest.databaseUrl, betaManifest.databaseUrl);
        assert.notEqual(alphaManifest.site.name, betaManifest.site.name);
      },
    );

    const activeBrowser = await chromium.launch({ channel: 'msedge', headless: true });
    browser = activeBrowser;
    await recordCheck(
      report,
      'm4-alpha-browser-desktop-mobile',
      'The synthetic non-grinder site is usable in Edge on desktop and mobile with isolated nouns and real links',
      async () => {
        await withPage(
          activeBrowser,
          report,
          'm4-alpha-desktop',
          { viewport: { width: 1440, height: 900 }, colorScheme: 'light' },
          async (page) => {
            page.setDefaultTimeout(8_000);
            await page.goto(`${alphaSite.server.baseUrl}/`, { waitUntil: 'networkidle' });
            await expect(page.getByRole('heading', { level: 1 })).toContainText('calipers');
            await expect(page.getByRole('link', { name: 'Brands', exact: true })).toBeVisible();
            await expect(page.getByRole('link', { name: 'Glossary', exact: true })).toBeVisible();
            await expect(page.getByRole('link', { name: 'Rankings', exact: true })).toBeVisible();
            assert.ok((await page.locator('body').innerText()).includes('Alpha 150'));
            await page.getByRole('link', { name: 'Brands', exact: true }).click();
            await page.waitForURL('**/brands/');
            await expect(page.getByRole('heading', { level: 1 })).toHaveText('Brands');
            await page.getByRole('link', { name: 'Glossary', exact: true }).click();
            await page.waitForURL('**/glossary/');
            await expect(page.getByRole('heading', { level: 1 })).toHaveText('Glossary');
            await captureScreenshot(page, report, 'm4-alpha-desktop', '1440x900', 'desktop');
          },
        );
        await withPage(
          activeBrowser,
          report,
          'm4-beta-mobile',
          {
            viewport: { width: 390, height: 844 },
            deviceScaleFactor: 2,
            isMobile: true,
            hasTouch: true,
            colorScheme: 'light',
          },
          async (page) => {
            page.setDefaultTimeout(8_000);
            await page.goto(`${betaSite.server.baseUrl}/`, { waitUntil: 'networkidle' });
            await expect(page.getByRole('heading', { level: 1 })).toContainText('calipers');
            await expect(page.getByText('Beta 150', { exact: true })).toBeVisible();
            const dimensions = await page.evaluate(() => ({
              documentWidth: document.documentElement.scrollWidth,
              bodyWidth: document.body.scrollWidth,
            }));
            assert.ok(dimensions.documentWidth <= 390);
            assert.ok(dimensions.bodyWidth <= 390);
            await captureScreenshot(
              page,
              report,
              'm4-beta-mobile',
              '390x844',
              'viewport-and-touch-emulation',
            );
          },
        );
      },
    );
  } catch (error) {
    recordFailure(
      report,
      'm4-reuse-prerequisites-or-build',
      'Two isolated Calipers sites build and run in the actual Astro pipeline',
      error,
    );
  } finally {
    if (browser !== undefined) await browser.close();
    if (alpha !== undefined) await alpha.server.close();
    if (beta !== undefined) await beta.server.close();
    await rm(tempRoot, { recursive: true, force: true });
    try {
      const reportPath = await writeReport(report);
      const passed = report.checks.filter((check) => check.status === 'passed').length;
      const failed = report.checks.filter((check) => check.status === 'failed').length;
      process.stdout.write(
        `${JSON.stringify({ status: report.status, passed, failed, screenshots: report.screenshots.length, report: reportPath })}\n`,
      );
    } catch (error) {
      process.stderr.write(`Could not write M4 reuse report: ${String(error)}\n`);
      process.exitCode = 1;
    }
    if (report.failures.length > 0) process.exitCode = 1;
  }
}

void main();
