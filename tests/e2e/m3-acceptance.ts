import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { chromium, expect, type Browser, type Page } from '@playwright/test';
import { formatFact } from '@wiki-forge/catalog';
import type {
  DerivedCatalog,
  ParameterDistribution,
  PublicProduct,
  RankingDefinition,
} from '@wiki-forge/catalog';
import { readPreparedContent } from '@wiki-forge/build/content';
import { captureScreenshot, withPage } from './probe-support.js';
import { acceptancePaths, loadAcceptanceData, type AcceptanceData } from './probe-data.js';
import { createReport, recordCheck, recordFailure, writeReport } from './report.js';
import { startBuiltSiteServer, type BuiltSiteServer } from './serve-built-site.js';

const DESKTOP = { viewport: { width: 1440, height: 900 }, colorScheme: 'light' as const };
const DARK_DESKTOP = { viewport: { width: 1440, height: 900 }, colorScheme: 'dark' as const };
const MOBILE = {
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
  colorScheme: 'light' as const,
};
const NARROW = {
  viewport: { width: 320, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
  colorScheme: 'light' as const,
};

function contentProduct(data: AcceptanceData, slug: string): PublicProduct {
  const product = data.products.find((item) => item.slug === slug);
  assert.ok(product, `Prepared data must contain product ${slug}`);
  return product;
}

function distributionFor(content: DerivedCatalog): ParameterDistribution {
  const distribution = content.distributions.find(
    (item) => item.group === 'all' && item.count > 0 && item.bins.length === 5,
  );
  assert.ok(distribution, 'Prepared content must contain an all-product five-bin distribution');
  return distribution;
}

function rankingFor(content: DerivedCatalog): RankingDefinition {
  const ranking = content.rankings.find((item) => item.group === 'all' && item.entries.length > 0);
  assert.ok(ranking, 'Prepared content must contain a non-empty all-product ranking');
  return ranking;
}

async function assertInternalLinks(page: Page, baseUrl: string): Promise<void> {
  const hrefs = await page
    .locator('a[href]')
    .evaluateAll((links) => [
      ...new Set(
        links
          .map((link) => link.getAttribute('href'))
          .filter((href): href is string => typeof href === 'string' && href.startsWith('/')),
      ),
    ]);
  const responses = await Promise.all(
    hrefs.map(async (href) => ({
      href,
      status: (await page.request.get(`${baseUrl}${href}`)).status(),
    })),
  );
  const broken = responses.filter(({ status }) => status >= 400);
  assert.deepEqual(broken, [], 'Every internal content link must resolve');
}

async function assertNoRootOverflow(page: Page, width: number): Promise<void> {
  const dimensions = await page.evaluate(() => ({
    documentWidth: document.documentElement.scrollWidth,
    bodyWidth: document.body.scrollWidth,
  }));
  assert.ok(
    dimensions.documentWidth <= width,
    `Document width ${String(dimensions.documentWidth)} exceeds ${String(width)}px`,
  );
  assert.ok(
    dimensions.bodyWidth <= width,
    `Body width ${String(dimensions.bodyWidth)} exceeds ${String(width)}px`,
  );
}

async function selectPickerProduct(page: Page, product: PublicProduct): Promise<void> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const picker = page.getByRole('combobox', { name: 'Add a grinder', exact: true });
      await picker.waitFor({ state: 'visible', timeout: 8_000 });
      await picker.fill(product.model);
      const option = page.getByRole('option').filter({ hasText: product.model }).first();
      await option.waitFor({ state: 'visible', timeout: 8_000 });
      await option.click();
      return;
    } catch (error) {
      lastError = error;
      await page.waitForTimeout(150);
    }
  }
  throw lastError;
}

async function main(): Promise<void> {
  const basePaths = acceptancePaths();
  const paths = {
    ...basePaths,
    outputDirectory: path.resolve(process.cwd(), 'artifacts/grinders/m3-acceptance'),
  };
  const report = { ...createReport(paths), title: 'M3 built-site real acceptance' };
  let data: AcceptanceData | undefined;
  let content: DerivedCatalog | undefined;
  let server: BuiltSiteServer | undefined;
  let browser: Browser | undefined;

  try {
    await mkdir(paths.outputDirectory, { recursive: true });
    data = await loadAcceptanceData(paths);
    content = readPreparedContent(paths.preparedDirectory);
    report.runtime.databaseUrl = data.reader.manifest.databaseUrl;
    server = await startBuiltSiteServer(paths.siteDirectory);
    report.runtime.baseUrl = server.baseUrl;
    browser = await chromium.launch({ channel: 'msedge', headless: true });
    report.runtime.browserVersion = browser.version();

    const acceptanceData = data;
    const siteContent = content;
    const builtServer = server;
    const activeBrowser = browser;
    const fellow = siteContent.brands.find((brand) => brand.id === 'fellow');
    assert.ok(fellow, 'Prepared content must contain the Fellow brand');
    const distribution = distributionFor(siteContent);
    const distributionDefinition = acceptanceData.reader.manifest.category.parameters.find(
      (definition) => definition.key === distribution.key,
    );
    assert.ok(distributionDefinition, `Category must define ${distribution.key}`);
    const ranking = rankingFor(siteContent);
    const enrichedEntry = Object.entries(siteContent.products).find(
      ([, enrichment]) =>
        enrichment.relatedSlugs.length > 0 && Object.keys(enrichment.positions).length > 0,
    );
    assert.ok(
      enrichedEntry,
      'Prepared content must contain a product with scales and related products',
    );
    const product = contentProduct(acceptanceData, enrichedEntry[0]);
    const leaderEntry = Object.entries(siteContent.products).find(
      ([, enrichment]) => enrichment.leaders.length > 0,
    );
    assert.ok(leaderEntry, 'Prepared content must contain a product with a derived leader');
    const leaderProduct = contentProduct(acceptanceData, leaderEntry[0]);
    const leaderEnrichment = siteContent.products[leaderProduct.slug];
    assert.ok(leaderEnrichment, `Content must contain enrichment for ${leaderProduct.slug}`);
    const category = acceptanceData.reader.manifest.category;
    const positionKeys = (enrichment: typeof leaderEnrichment): string[] =>
      Object.entries(enrichment.positions)
        .filter(
          ([key, position]) =>
            category.parameters.some((definition) => definition.key === key) &&
            position.count >= 3 &&
            Number.isFinite(position.min) &&
            Number.isFinite(position.max) &&
            position.max > position.min,
        )
        .map(([key]) => key);

    await recordCheck(
      report,
      'm3-brand-directory-and-pinned-brand-query',
      'Brand directory counts match prepared content and a brand page cannot be escaped by another brand query',
      async () => {
        await withPage(activeBrowser, report, 'm3-brands', DESKTOP, async (page) => {
          page.setDefaultTimeout(8_000);
          await page.goto(`${builtServer.baseUrl}/brands/`, { waitUntil: 'networkidle' });
          const rows = await page.locator('[data-brand-list] li').evaluateAll((items) =>
            items.map((item) => ({
              href: item.querySelector('a')?.getAttribute('href'),
              text: item.textContent.replace(/\s+/g, ' ').trim(),
            })),
          );
          assert.equal(rows.length, siteContent.brands.length);
          for (const brand of siteContent.brands) {
            const row = rows.find((item) => item.href === `/brands/${brand.id}/`);
            assert.ok(row, `Directory must link ${brand.name}`);
            assert.ok(
              row.text.includes(
                `${String(brand.count)} ${brand.count === 1 ? 'grinder' : 'grinders'}`,
              ),
            );
          }
          await page.getByRole('link', { name: fellow.name, exact: true }).click();
          await page.waitForURL(`**/brands/${fellow.id}/`);
          await expect(page.getByRole('heading', { level: 1 })).toHaveText(fellow.name);
          const fellowExpected = acceptanceData.reader.query({
            brands: [fellow.name],
            includeDiscontinued: false,
            sortKey: 'release_year',
            direction: 'desc',
            page: 1,
            pageSize: 12,
          });
          const visibleSlugs = async (): Promise<(string | null)[]> =>
            page
              .locator('[data-product-slug]')
              .evaluateAll((elements) =>
                elements
                  .filter((element) => element.checkVisibility())
                  .map((element) => element.getAttribute('data-product-slug')),
              );
          await expect
            .poll(visibleSlugs, { timeout: 12_000 })
            .toEqual(fellowExpected.products.map(({ slug }) => slug));
          const visible = await visibleSlugs();
          assert.deepEqual(
            visible,
            fellowExpected.products.map(({ slug }) => slug),
          );
          await page.goto(`${builtServer.baseUrl}/brands/${fellow.id}/?brand=baratza`, {
            waitUntil: 'networkidle',
          });
          await expect
            .poll(() => new URL(page.url()).searchParams.getAll('brand'))
            .toEqual([fellow.name]);
          await expect(page.locator('[data-product-slug]').first()).toBeVisible();
          const escapedVisible = await page
            .locator('[data-product-slug]')
            .evaluateAll((elements) =>
              elements
                .filter((element) => element.checkVisibility())
                .map((element) => element.getAttribute('data-product-slug')),
            );
          assert.deepEqual(
            escapedVisible,
            fellowExpected.products.map(({ slug }) => slug),
          );
          await assertInternalLinks(page, builtServer.baseUrl);
        });
      },
    );

    await recordCheck(
      report,
      'm3-glossary-distribution-matches-content-database',
      'Glossary statistics and five bins match the prepared content database',
      async () => {
        await withPage(activeBrowser, report, 'm3-glossary-dark', DARK_DESKTOP, async (page) => {
          page.setDefaultTimeout(8_000);
          await page.goto(`${builtServer.baseUrl}/glossary/${distribution.key}/`, {
            waitUntil: 'networkidle',
          });
          await expect(page.locator('[data-glossary-entry]')).toBeVisible();
          await expect(page.getByRole('heading', { level: 1 })).toHaveText(
            distributionDefinition.label,
          );
          const stats = await page
            .locator('.glossary-distribution__stats > div')
            .evaluateAll((items) =>
              items.map((item) => ({
                label: item.querySelector('dt')?.textContent ?? '',
                value: item.querySelector('dd')?.textContent ?? '',
              })),
            );
          const statMap = new Map(stats.map((item) => [item.label, item.value]));
          const display = (value: number): string =>
            formatFact(
              { value, unit: distributionDefinition.unit, sources: [] },
              distributionDefinition,
            ).primary;
          assert.equal(statMap.get('Known values'), String(distribution.count));
          assert.equal(statMap.get('Minimum'), display(distribution.min));
          assert.equal(statMap.get('Median'), display(distribution.median));
          assert.equal(statMap.get('Maximum'), display(distribution.max));
          const bins = await page.locator('.glossary-bins__item').evaluateAll((items) =>
            items.map((item) => ({
              label: item.getAttribute('aria-label'),
              count: item.querySelector('.glossary-bins__count')?.textContent ?? '',
            })),
          );
          assert.equal(bins.length, 5);
          assert.deepEqual(
            bins.map((bin) => Number(bin.count)),
            distribution.bins.map((bin) => bin.count),
          );
          const browse = page.getByRole('link', {
            name: 'Browse grinders within this range',
            exact: true,
          });
          assert.ok((await browse.getAttribute('href'))?.includes(`min.${distribution.key}`));
          await assertNoRootOverflow(page, 1440);
          await assertInternalLinks(page, builtServer.baseUrl);
          await captureScreenshot(page, report, 'm3-glossary-dark', '1440x900', 'desktop');
        });
      },
    );

    await recordCheck(
      report,
      'm3-ranking-order-ties-sources-and-links',
      'Ranking order and tied ranks match the prepared ranking, with sourced facts and real product/compare links',
      async () => {
        await withPage(activeBrowser, report, 'm3-ranking-dark', DARK_DESKTOP, async (page) => {
          page.setDefaultTimeout(8_000);
          await page.goto(`${builtServer.baseUrl}/rankings/${ranking.key}/`, {
            waitUntil: 'networkidle',
          });
          const rows = await page
            .locator('[data-ranking-results] .ranking-item')
            .evaluateAll((items) =>
              items.map((item) => ({
                rank: item.querySelector('[aria-label^="Rank "]')?.textContent ?? '',
                productHref: item.querySelector('.ranking-item__model')?.getAttribute('href'),
                compareHref: item.querySelector('.ranking-item__compare')?.getAttribute('href'),
                sourceCount: item.querySelectorAll('[data-source-trigger]').length,
              })),
            );
          assert.equal(rows.length, ranking.entries.length);
          assert.deepEqual(
            rows.map((row) => row.productHref?.split('/')[2]),
            ranking.entries.map((entry) => entry.slug),
          );
          assert.deepEqual(
            rows.map((row) => Number(row.rank.replace('Rank ', ''))),
            ranking.entries.map((entry) => entry.rank),
          );
          assert.ok(rows.every((row) => row.sourceCount > 0));
          assert.ok(rows.every((row) => row.compareHref?.startsWith('/compare/?product=')));
          const firstEntry = ranking.entries[0];
          assert.ok(firstEntry, 'Ranking must contain a first entry');
          const firstProduct = contentProduct(acceptanceData, firstEntry.slug);
          const firstSource = firstProduct.facts[ranking.key]?.sources[0];
          assert.ok(firstSource, 'Ranked fact must have source evidence');
          await page.locator('[data-ranking-results] [data-source-trigger]').first().click();
          await expect(page.getByRole('heading', { name: 'Sources', exact: true })).toBeVisible();
          assert.equal(
            await page
              .getByRole('link', { name: 'Open source', exact: true })
              .first()
              .getAttribute('href'),
            firstSource.url,
          );
          await page.keyboard.press('Escape');
          await assertNoRootOverflow(page, 1440);
          await assertInternalLinks(page, builtServer.baseUrl);
          await captureScreenshot(page, report, 'm3-ranking-dark', '1440x900', 'desktop');
        });
      },
    );

    await recordCheck(
      report,
      'm3-mini-scales-and-leader-badges',
      'Valid derived positions render focusable mini-scales in list, detail, and compare views; invalid positions stay absent and leader badges explain direction and ties',
      async () => {
        const detailKeys = positionKeys(leaderEnrichment);
        assert.ok(detailKeys.length > 0, 'Leader product must have at least one valid position');
        await withPage(activeBrowser, report, 'm3-mini-scale-detail', DESKTOP, async (page) => {
          page.setDefaultTimeout(8_000);
          await page.goto(`${builtServer.baseUrl}/products/${leaderProduct.slug}/`, {
            waitUntil: 'networkidle',
          });
          await expect(page.getByRole('heading', { level: 1 })).toHaveText(leaderProduct.model);
          await expect(page.locator('[data-parameter-scale]')).toHaveCount(detailKeys.length);
          for (const key of detailKeys) {
            const mini = page.locator(
              `[data-parameter-key="${key}"] [data-parameter-mini-scale="${key}"]`,
            );
            await expect(mini).toHaveCount(1);
            const position = leaderEnrichment.positions[key];
            assert.ok(position, `Position ${key} must exist in the prepared enrichment`);
            const description = await mini.getAttribute('aria-label');
            assert.ok(description?.includes(`${String(position.count)} recorded`));
            await mini.focus();
            await expect(mini).toBeFocused();
          }
          const numericKeys = category.parameters
            .filter((definition) => definition.type === 'number')
            .map((definition) => definition.key);
          for (const key of numericKeys.filter((value) => !detailKeys.includes(value))) {
            await expect(
              page.locator(`[data-parameter-key="${key}"] [data-parameter-mini-scale="${key}"]`),
            ).toHaveCount(0);
          }
          for (const key of leaderEnrichment.leaders) {
            const definition = category.parameters.find((item) => item.key === key);
            const position = leaderEnrichment.positions[key];
            assert.ok(definition?.preferredDirection, `Leader ${key} needs a preferred direction`);
            assert.ok(position, `Leader ${key} needs a position`);
            const badge = page.locator(`[data-product-leader="${key}"]`);
            await expect(badge).toHaveCount(1);
            const badgeText = (await badge.innerText()).toLocaleLowerCase('en-US');
            const directionWords =
              definition.preferredDirection === 'lower'
                ? ['lowest', 'lightest']
                : ['highest', 'heaviest'];
            assert.ok(
              directionWords.some((word) => badgeText.includes(word)),
              `Leader ${key} must state a ${definition.preferredDirection} result: ${badgeText}`,
            );
            if (position.equalCount > 1) {
              assert.match(
                badgeText,
                /joint|tie|tied/,
                `Leader ${key} must state that the result is tied: ${badgeText}`,
              );
            }
          }
        });

        const firstDetailKey = detailKeys[0];
        assert.ok(firstDetailKey, 'Leader product must have a first valid position');
        await withPage(activeBrowser, report, 'm3-mini-scale-narrow', NARROW, async (page) => {
          page.setDefaultTimeout(8_000);
          await page.goto(`${builtServer.baseUrl}/products/${leaderProduct.slug}/`, {
            waitUntil: 'networkidle',
          });
          await expect(page.getByRole('heading', { level: 1 })).toHaveText(leaderProduct.model);
          await assertNoRootOverflow(page, 320);
          const mini = page.locator(`[data-parameter-mini-scale="${firstDetailKey}"]`);
          const position = leaderEnrichment.positions[firstDetailKey];
          assert.ok(position);
          await expect(mini).toHaveCount(1);
          assert.ok(
            (await mini.getAttribute('aria-label'))?.includes(`${String(position.count)} recorded`),
          );
          await mini.focus();
          await expect(mini).toBeFocused();
        });

        const listPage = acceptanceData.reader.query({
          brands: [],
          includeDiscontinued: false,
          sortKey: 'release_year',
          direction: 'desc',
          page: 1,
          pageSize: 12,
        });
        const listProduct = listPage.products.find((item) => {
          const enrichment = siteContent.products[item.slug];
          return (
            enrichment !== undefined &&
            positionKeys(enrichment).some((key) => category.listFields.includes(key))
          );
        });
        assert.ok(listProduct, 'First catalog page must contain a product with a valid position');
        const listEnrichment = siteContent.products[listProduct.slug];
        assert.ok(listEnrichment);
        const listKeys = positionKeys(listEnrichment).filter((key) =>
          category.listFields.includes(key),
        );
        await withPage(activeBrowser, report, 'm3-mini-scale-list', DESKTOP, async (page) => {
          page.setDefaultTimeout(8_000);
          await page.goto(`${builtServer.baseUrl}/`, { waitUntil: 'networkidle' });
          const row = page.locator(`[data-product-slug="${listProduct.slug}"]`);
          await expect(row).toBeVisible();
          for (const key of listKeys) {
            await expect(row.locator(`[data-parameter-mini-scale="${key}"]`)).toHaveCount(1);
          }
        });

        const compareProduct = listPage.products.find((item) => item.slug !== listProduct.slug);
        assert.ok(compareProduct, 'First catalog page must contain a second comparison product');
        const compareEnrichment = siteContent.products[compareProduct.slug];
        assert.ok(compareEnrichment, `Content must contain enrichment for ${compareProduct.slug}`);
        const compareKeys = [
          ...new Set([...positionKeys(listEnrichment), ...positionKeys(compareEnrichment)]),
        ];
        await withPage(activeBrowser, report, 'm3-mini-scale-compare', DESKTOP, async (page) => {
          page.setDefaultTimeout(8_000);
          await page.goto(
            `${builtServer.baseUrl}/compare/?product=${listProduct.slug}&product=${compareProduct.slug}`,
            { waitUntil: 'networkidle' },
          );
          await expect(page.locator('[data-compare-slug]')).toHaveCount(2);
          for (const key of compareKeys) {
            const usableCount = [listEnrichment, compareEnrichment].filter((enrichment) =>
              positionKeys(enrichment).includes(key),
            ).length;
            await expect(
              page.locator(
                `[data-compare-parameter="${key}"] [data-parameter-mini-scale="${key}"]`,
              ),
            ).toHaveCount(usableCount);
          }
        });
      },
    );

    await recordCheck(
      report,
      'm3-product-scales-questions-related-and-compare',
      'Product scales, questions, related count, and related comparison links match real prepared enrichment',
      async () => {
        await withPage(activeBrowser, report, 'm3-product-enrichment', DESKTOP, async (page) => {
          page.setDefaultTimeout(8_000);
          await page.goto(`${builtServer.baseUrl}/products/${product.slug}/`, {
            waitUntil: 'networkidle',
          });
          await expect(page.getByRole('heading', { level: 1 })).toHaveText(product.model);
          const enrichment = siteContent.products[product.slug];
          assert.ok(enrichment, `Content must contain enrichment for ${product.slug}`);
          const expectedScales = Object.values(enrichment.positions).filter(
            (position) => position.count >= 3 && position.max > position.min,
          );
          assert.equal(
            await page.locator('.product-parameter-scales__list > *').count(),
            expectedScales.length,
          );
          const expectedQuestions = acceptanceData.reader.manifest.category.parameters
            .filter(
              (definition) =>
                product.facts[definition.key]?.sources.length &&
                [
                  'weight',
                  'capacity',
                  'burr_diameter',
                  'burr_shape',
                  'grinder_type',
                  'adjustment',
                  'power',
                ].includes(definition.key),
            )
            .slice(0, 5);
          assert.equal(
            await page.locator('[data-product-questions] .product-question').count(),
            expectedQuestions.length,
          );
          const expectedRelated = enrichment.relatedSlugs
            .filter(
              (slug) =>
                slug !== product.slug && acceptanceData.products.some((item) => item.slug === slug),
            )
            .slice(0, 3);
          assert.equal(
            await page.locator('[data-related-products] .product-related__item').count(),
            expectedRelated.length,
          );
          const relatedCompare = page
            .locator('[data-related-products] .product-related__compare')
            .first();
          if (expectedRelated.length > 0) {
            const firstRelated = expectedRelated[0];
            assert.ok(firstRelated, 'Related product list must contain a first product');
            const relatedHref = await relatedCompare.getAttribute('href');
            assert.ok(relatedHref?.includes(`product=${product.slug}`));
            assert.ok(relatedHref?.includes(`product=${firstRelated}`));
            await relatedCompare.click();
            await page.waitForURL('**/compare/?*');
            assert.deepEqual(new URL(page.url()).searchParams.getAll('product'), [
              product.slug,
              firstRelated,
            ]);
            const extras = acceptanceData.products
              .filter((item) => ![product.slug, firstRelated].includes(item.slug))
              .slice(0, 2);
            for (const extra of extras) {
              await page.getByRole('button', { name: 'Add a grinder', exact: true }).click();
              await selectPickerProduct(page, extra);
              await expect(page.locator('[data-compare-slug]')).toHaveCount(
                2 + extras.indexOf(extra) + 1,
              );
            }
            assert.ok(
              (await page
                .getByRole('button', { name: 'Add a grinder', exact: true })
                .isDisabled()) || extras.length < 2,
            );
          }
          await captureScreenshot(page, report, 'm3-product-dark', '1440x900', 'desktop');
          await assertInternalLinks(page, builtServer.baseUrl);
        });
        await withPage(activeBrowser, report, 'm3-product-mobile', MOBILE, async (page) => {
          page.setDefaultTimeout(8_000);
          await page.goto(`${builtServer.baseUrl}/products/${product.slug}/`, {
            waitUntil: 'networkidle',
          });
          await expect(page.getByRole('heading', { level: 1 })).toHaveText(product.model);
          await assertNoRootOverflow(page, 390);
          await captureScreenshot(
            page,
            report,
            'm3-product-mobile',
            '390x844',
            'viewport-and-touch-emulation',
          );
        });
        await withPage(activeBrowser, report, 'm3-product-narrow', NARROW, async (page) => {
          page.setDefaultTimeout(8_000);
          await page.goto(`${builtServer.baseUrl}/products/${product.slug}/`, {
            waitUntil: 'networkidle',
          });
          await assertNoRootOverflow(page, 320);
          await captureScreenshot(
            page,
            report,
            'm3-product-320',
            '320x844',
            'viewport-and-touch-emulation',
          );
        });
      },
    );

    await recordCheck(
      report,
      'm3-browser-diagnostics-clean',
      'No unexpected browser diagnostics remain after M3 content checks',
      () => {
        const unexpected = report.diagnostics.filter((entry) => !entry.expected);
        assert.deepEqual(unexpected, []);
      },
    );
  } catch (error) {
    recordFailure(
      report,
      'm3-acceptance-prerequisites',
      'Prepared M3 content, built site, temporary HTTP service, and Microsoft Edge are available',
      error,
    );
  } finally {
    report.intentionalFailureActive = false;
    if (browser !== undefined) {
      try {
        await browser.close();
      } catch (error) {
        recordFailure(report, 'm3-cleanup-browser', 'Microsoft Edge closes cleanly', error);
      }
    }
    if (server !== undefined) {
      try {
        await server.close();
      } catch (error) {
        recordFailure(report, 'm3-cleanup-server', 'Static HTTP server closes cleanly', error);
      }
    }
    if (data !== undefined) {
      try {
        data.reader.close();
      } catch (error) {
        recordFailure(report, 'm3-cleanup-reader', 'Prepared reader closes cleanly', error);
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
      process.stderr.write(`Could not write M3 report: ${String(error)}\n`);
      process.exitCode = 1;
    }
    if (report.failures.length > 0) process.exitCode = 1;
  }
}

void main();
