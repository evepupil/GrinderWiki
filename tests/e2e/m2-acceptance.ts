import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { chromium, expect, type Browser, type Page } from '@playwright/test';
import { formatFact, fromDisplayFilter } from '@wiki-forge/catalog';
import type { CatalogQuery, PublicProduct } from '@wiki-forge/catalog';
import {
  compareColumnSlugs,
  DESKTOP,
  expectFocusRestored,
  MOBILE,
  readTableSnapshot,
  requireM2Site,
  waitForFilteredCatalog,
} from './m2-support.js';
import { loadAcceptanceData, acceptancePaths, type AcceptanceData } from './probe-data.js';
import { assertSourceEvidence, captureScreenshot, withPage } from './probe-support.js';
import { createReport, recordCheck, recordFailure, writeReport } from './report.js';
import { startBuiltSiteServer, type BuiltSiteServer } from './serve-built-site.js';

const ODE_SLUG = 'fellow-ode-brew-grinder-gen-2';
const NICHE_SLUG = 'niche-zero';

function productBySlug(data: AcceptanceData, slug: string): PublicProduct {
  const product = data.products.find((item) => item.slug === slug);
  assert.ok(product, `Prepared data must contain ${slug}`);
  return product;
}

function catalogQuery(overrides: Partial<CatalogQuery> = {}): CatalogQuery {
  return {
    brands: [],
    includeDiscontinued: false,
    sortKey: 'release_year',
    direction: 'desc',
    page: 1,
    pageSize: 12,
    ...overrides,
  };
}

function searchValues(page: Page, key: 'compare' | 'product' = 'compare'): string[] {
  return new URL(page.url()).searchParams.getAll(key);
}

async function waitForComparison(page: Page, slugs: readonly string[]): Promise<void> {
  await expect.poll(() => compareColumnSlugs(page), { timeout: 12_000 }).toEqual([...slugs]);
}

async function selectPickerProduct(
  page: Page,
  label: string,
  product: PublicProduct,
): Promise<void> {
  const picker = page.getByRole('combobox', { name: label, exact: true });
  await picker.fill(product.model);
  const option = page.getByRole('option').filter({ hasText: product.model }).first();
  await option.waitFor({ state: 'visible', timeout: 8_000 });
  await option.click();
}

async function main(): Promise<void> {
  const basePaths = acceptancePaths();
  const paths = {
    ...basePaths,
    outputDirectory: path.resolve(process.cwd(), 'artifacts/grinders/m2-acceptance'),
  };
  const report = { ...createReport(paths), title: 'M2 built-site real acceptance' };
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

    const acceptanceData = data;
    const builtServer = server;
    const activeBrowser = browser;

    const ode = productBySlug(acceptanceData, ODE_SLUG);
    const niche = productBySlug(acceptanceData, NICHE_SLUG);

    await recordCheck(
      report,
      'm2-header-search-enter-and-o-de-normalization',
      'Header suggestions find the Ode product with Ode and o-de input, and Enter opens its real product page',
      async () => {
        await withPage(activeBrowser, report, 'm2-header-search', DESKTOP, async (page) => {
          page.setDefaultTimeout(8_000);
          await page.goto(builtServer.baseUrl, { waitUntil: 'networkidle' });
          await requireM2Site(page, acceptanceData, builtServer.baseUrl);
          const search = page.getByRole('combobox', { name: 'Search grinders', exact: true });

          await search.fill('Ode');
          await page
            .getByRole('option')
            .filter({ hasText: ode.model })
            .first()
            .waitFor({ state: 'visible' });
          await search.press('ArrowDown');
          await search.press('Enter');
          await page.waitForURL(`**/products/${ODE_SLUG}/`);
          assert.equal(new URL(page.url()).pathname, `/products/${ODE_SLUG}/`);
          assert.equal(
            (await page.getByRole('heading', { level: 1 }).innerText()).trim(),
            ode.model,
          );

          await page.goto(builtServer.baseUrl, { waitUntil: 'networkidle' });
          const normalizedSearch = page.getByRole('combobox', {
            name: 'Search grinders',
            exact: true,
          });
          await normalizedSearch.fill('o-de');
          await page
            .getByRole('option')
            .filter({ hasText: ode.model })
            .first()
            .waitFor({ state: 'visible' });
          await normalizedSearch.press('ArrowDown');
          await normalizedSearch.press('Enter');
          await page.waitForURL(`**/products/${ODE_SLUG}/`);
          assert.equal(new URL(page.url()).pathname, `/products/${ODE_SLUG}/`);
        });
      },
    );

    await recordCheck(
      report,
      'm2-search-brand-range-enum-matches-oracle',
      'Search, brand, numeric range, and enum filters produce the same models and total as the prepared reader',
      async () => {
        await withPage(activeBrowser, report, 'm2-filter-combination', DESKTOP, async (page) => {
          page.setDefaultTimeout(8_000);
          const baseUrl = builtServer.baseUrl;
          await page.goto(baseUrl, { waitUntil: 'networkidle' });
          const search = page.getByRole('textbox', { name: 'Filter results', exact: true });
          await search.fill('Ode');
          await waitForFilteredCatalog(page, acceptanceData, catalogQuery({ search: 'Ode' }));

          const brand = acceptanceData.reader.manifest.brands.find(
            (value) => value.toLocaleLowerCase() === 'fellow',
          );
          assert.ok(brand, 'Prepared data must contain the Fellow brand');
          const desktopFilters = page.locator('aside[aria-labelledby="desktop-filters-heading"]');
          await desktopFilters
            .getByRole('checkbox', { name: new RegExp(`^${brand}(?: \\(|$)`, 'i') })
            .check();
          await waitForFilteredCatalog(
            page,
            acceptanceData,
            catalogQuery({ search: 'Ode', brands: [brand] }),
          );

          await desktopFilters.getByText('Burrs', { exact: true }).click();
          const burrDefinition = acceptanceData.reader.manifest.category.parameters.find(
            (parameter) => parameter.key === 'burr_diameter',
          );
          assert.ok(burrDefinition, 'Prepared category must define burr diameter');
          const burrRange = {
            min: fromDisplayFilter(2.3, burrDefinition),
            max: fromDisplayFilter(2.8, burrDefinition),
          };
          const minimumInput = desktopFilters.getByRole('spinbutton', {
            name: /Burr diameter minimum/i,
          });
          await minimumInput.fill('2.3');
          await minimumInput.press('Tab');
          await waitForFilteredCatalog(
            page,
            acceptanceData,
            catalogQuery({
              search: 'Ode',
              brands: [brand],
              ranges: { burr_diameter: { min: burrRange.min } },
            }),
          );
          const maximumInput = desktopFilters.getByRole('spinbutton', {
            name: /Burr diameter maximum/i,
          });
          await maximumInput.fill('2.8');
          await maximumInput.press('Tab');
          await waitForFilteredCatalog(
            page,
            acceptanceData,
            catalogQuery({
              search: 'Ode',
              brands: [brand],
              ranges: { burr_diameter: burrRange },
            }),
          );

          await desktopFilters.getByText('Basic information', { exact: true }).click();
          await desktopFilters.getByRole('checkbox', { name: /^electric(?: \(|$)/i }).check();
          const expected = await waitForFilteredCatalog(
            page,
            acceptanceData,
            catalogQuery({
              search: 'Ode',
              brands: [brand],
              ranges: { burr_diameter: burrRange },
              selections: { grinder_type: ['electric'] },
            }),
          );
          assert.ok(expected.products.some((product) => product.slug === ODE_SLUG));
          assert.equal(expected.total, 1);
          assert.equal(
            await page.locator('[data-product-slug]').filter({ visible: true }).count(),
            1,
          );
        });
      },
    );

    await recordCheck(
      report,
      'm2-custom-columns-change-real-table-header',
      'Changing the visible columns updates the actual product table header',
      async () => {
        await withPage(activeBrowser, report, 'm2-custom-columns', DESKTOP, async (page) => {
          page.setDefaultTimeout(8_000);
          const baseUrl = builtServer.baseUrl;
          await page.goto(baseUrl, { waitUntil: 'networkidle' });
          await waitForFilteredCatalog(page, acceptanceData, catalogQuery());
          const before = await readTableSnapshot(page);
          assert.ok(!before.headers.some((header) => header.startsWith('Power')));

          const menu = page.locator('details.catalog-columns-menu');
          await menu.locator('summary[aria-label="Columns"]').click();
          await menu.getByLabel('Power', { exact: true }).check();
          await expect
            .poll(() => readTableSnapshot(page).then(({ headers }) => headers))
            .toEqual(expect.arrayContaining([expect.stringMatching(/^Power/)]));
          const after = await readTableSnapshot(page);
          assert.ok(after.headers.includes('Grinder'));
          assert.ok(after.headers.some((header) => header.startsWith('Power')));
          await captureScreenshot(page, report, 'm2-custom-columns', '1440x900', 'desktop');
        });
      },
    );

    await recordCheck(
      report,
      'm2-cross-page-selection-preserves-compare-url',
      'Selecting products on two pages keeps both real slugs in the comparison URL',
      async () => {
        await withPage(activeBrowser, report, 'm2-cross-page-compare', DESKTOP, async (page) => {
          page.setDefaultTimeout(8_000);
          const baseUrl = builtServer.baseUrl;
          await page.goto(baseUrl, { waitUntil: 'networkidle' });
          const firstQuery = catalogQuery({ pageSize: 6 });
          await page
            .getByRole('combobox', { name: 'Results per page', exact: true })
            .selectOption('6');
          const firstPage = await waitForFilteredCatalog(page, acceptanceData, firstQuery);
          const first = firstPage.products[0];
          assert.ok(first, 'First page must contain a product');
          const secondPageQuery = catalogQuery({ pageSize: 6, page: 2 });
          const secondPage = acceptanceData.reader.query(secondPageQuery);
          const second = secondPage.products[0];
          assert.ok(second, 'Second page must contain a product');

          await page
            .locator('[data-catalog] table')
            .getByRole('checkbox', { name: `Compare ${first.model}`, exact: true })
            .check();
          await expect(page.locator('[data-comparison-tray]')).toBeVisible();
          await page.getByRole('button', { name: 'Next page', exact: true }).click();
          await waitForFilteredCatalog(page, acceptanceData, secondPageQuery);
          await page
            .locator('[data-catalog] table')
            .getByRole('checkbox', { name: `Compare ${second.model}`, exact: true })
            .check();

          await expect(
            page.getByRole('link', { name: 'Compare 2 grinders', exact: true }),
          ).toBeVisible();
          assert.deepEqual(searchValues(page), [first.slug, second.slug]);
          await captureScreenshot(page, report, 'm2-cross-page-compare', '1440x900', 'desktop');
        });
      },
    );

    await recordCheck(
      report,
      'm2-compare-restore-differences-and-four-way-controls',
      'Comparison restores two real products, filters equal rows, and supports unique add, replace, and remove up to four products',
      async () => {
        await withPage(activeBrowser, report, 'm2-compare-controls', DESKTOP, async (page) => {
          page.setDefaultTimeout(8_000);
          const baseUrl = builtServer.baseUrl;
          await page.goto(`${baseUrl}/compare/?product=${ODE_SLUG}&product=${NICHE_SLUG}`, {
            waitUntil: 'networkidle',
          });
          await waitForComparison(page, [ODE_SLUG, NICHE_SLUG]);
          assert.deepEqual(await compareColumnSlugs(page), [ODE_SLUG, NICHE_SLUG]);
          const burrDefinition = acceptanceData.reader.manifest.category.parameters.find(
            (parameter) => parameter.key === 'burr_diameter',
          );
          const burrFact = ode.facts['burr_diameter'];
          assert.ok(burrDefinition && burrFact, 'Ode must include a sourced burr diameter');
          const burrText = await page
            .locator('[data-compare-parameter="burr_diameter"]')
            .innerText();
          assert.ok(
            burrText.includes(
              formatFact(burrFact, burrDefinition).primary.replaceAll('\u00a0', ' '),
            ),
            'Comparison must show the prepared Ode burr diameter',
          );
          const comparedModels = await page.locator('[data-compare-slug]').allInnerTexts();
          assert.ok(comparedModels.some((text) => text.includes(ode.model)));
          assert.ok(comparedModels.some((text) => text.includes(niche.model)));
          const rowsBefore = await page.locator('[data-compare-parameter]').count();
          await page.getByRole('checkbox', { name: 'Only differences', exact: true }).check();
          await expect
            .poll(() => page.locator('[data-compare-parameter]').count())
            .toBeLessThan(rowsBefore);

          const extras = acceptanceData.products.filter(
            (product) => ![ODE_SLUG, NICHE_SLUG].includes(product.slug),
          );
          const third = extras[0];
          const fourth = extras[1];
          const replacement = extras[2];
          assert.ok(
            third && fourth && replacement,
            'Prepared data must contain three extra products',
          );
          await page.getByRole('button', { name: 'Add a grinder', exact: true }).click();
          await selectPickerProduct(page, 'Add a grinder', third);
          await waitForComparison(page, [ODE_SLUG, NICHE_SLUG, third.slug]);
          await page.getByRole('button', { name: 'Add a grinder', exact: true }).click();
          await selectPickerProduct(page, 'Add a grinder', fourth);
          await waitForComparison(page, [ODE_SLUG, NICHE_SLUG, third.slug, fourth.slug]);
          await expect(
            page.getByRole('button', { name: 'Add a grinder', exact: true }),
          ).toBeDisabled();

          const firstColumn = page.locator(`[data-compare-slug="${ODE_SLUG}"]`);
          await firstColumn.getByRole('button', { name: 'Replace', exact: true }).click();
          const replacementPicker = page.getByRole('combobox', {
            name: `Replace ${ode.brand} ${ode.model}`,
            exact: true,
          });
          await replacementPicker.fill(niche.model);
          await expect(page.getByRole('option').filter({ hasText: niche.model })).toHaveCount(0);
          await replacementPicker.fill(replacement.model);
          await page
            .getByRole('option')
            .filter({ hasText: replacement.model })
            .first()
            .waitFor({ state: 'visible' });
          await page.getByRole('option').filter({ hasText: replacement.model }).first().click();
          const selectedAfterReplace = [replacement.slug, NICHE_SLUG, third.slug, fourth.slug];
          await waitForComparison(page, selectedAfterReplace);
          assert.equal(new Set(await compareColumnSlugs(page)).size, 4);

          await page
            .locator(`[data-compare-slug="${NICHE_SLUG}"]`)
            .getByRole('button', { name: 'Remove', exact: true })
            .click();
          await waitForComparison(page, [replacement.slug, third.slug, fourth.slug]);
          assert.deepEqual(searchValues(page, 'product'), [
            replacement.slug,
            third.slug,
            fourth.slug,
          ]);
          await captureScreenshot(page, report, 'm2-compare-controls', '1440x900', 'desktop');
        });
      },
    );

    await recordCheck(
      report,
      'm2-mobile-scroll-source-close-focus',
      'At 390px the comparison keeps two columns in a local horizontal scroller and source dialog close restores focus',
      async () => {
        await withPage(activeBrowser, report, 'm2-mobile-compare', MOBILE, async (page) => {
          page.setDefaultTimeout(8_000);
          const baseUrl = builtServer.baseUrl;
          const mobileExtras = acceptanceData.products.filter(
            (product) => ![ODE_SLUG, NICHE_SLUG].includes(product.slug),
          );
          const mobileThird = mobileExtras[0];
          const mobileFourth = mobileExtras[1];
          assert.ok(
            mobileThird && mobileFourth,
            'Prepared data must contain mobile comparison extras',
          );
          const mobileSlugs = [ODE_SLUG, NICHE_SLUG, mobileThird.slug, mobileFourth.slug];
          const mobileSearch = mobileSlugs
            .map((slug) => `product=${encodeURIComponent(slug)}`)
            .join('&');
          await page.goto(`${baseUrl}/compare/?${mobileSearch}`, { waitUntil: 'networkidle' });
          await waitForComparison(page, mobileSlugs);
          const region = page.getByRole('region', { name: 'Grinder specification comparison' });
          const dimensions = await region.evaluate((element) => ({
            clientWidth: element.clientWidth,
            scrollWidth: element.scrollWidth,
            documentWidth: document.documentElement.scrollWidth,
          }));
          assert.ok(
            dimensions.scrollWidth > dimensions.clientWidth,
            'Four mobile comparison columns must scroll locally',
          );
          assert.ok(
            dimensions.documentWidth <= 390,
            `Document width ${String(dimensions.documentWidth)} exceeds mobile viewport`,
          );

          const regionBox = await region.boundingBox();
          assert.ok(regionBox, 'Mobile comparison region must have a visible box');
          const initialColumns = await page.locator('[data-compare-slug]').evaluateAll((elements) =>
            elements.map((element) => {
              const box = element.getBoundingClientRect();
              return {
                slug: element.getAttribute('data-compare-slug'),
                left: box.left,
                right: box.right,
              };
            }),
          );
          const visibleRight = regionBox.x + regionBox.width;
          assert.ok((initialColumns[0]?.right ?? Number.POSITIVE_INFINITY) <= visibleRight);
          assert.ok((initialColumns[1]?.right ?? Number.POSITIVE_INFINITY) <= visibleRight);

          const trigger = page.locator('[data-source-trigger]').first();
          await trigger.click();
          const dialog = page.getByRole('dialog').last();
          await expect(dialog).toBeVisible();
          const sourceProduct = productBySlug(acceptanceData, ODE_SLUG);
          await assertSourceEvidence(dialog, sourceProduct);
          await dialog.getByRole('button', { name: 'Close', exact: true }).click();
          await expectFocusRestored(trigger);
          await region.hover();
          await page.mouse.wheel(600, 0);
          await region.focus();
          await page.keyboard.press('End');
          for (let press = 0; press < 12; press += 1) {
            await page.keyboard.press('ArrowRight');
          }
          const readFourthState = async (): Promise<{
            readonly visible: boolean;
            readonly scrollLeft: number;
            readonly scrollWidth: number;
            readonly clientWidth: number;
          }> => {
            return region.evaluate((element, slug) => {
              const target = element.querySelector<HTMLElement>(`[data-compare-slug="${slug}"]`);
              const regionBox = element.getBoundingClientRect();
              const targetBox = target?.getBoundingClientRect();
              return {
                visible:
                  targetBox !== undefined &&
                  targetBox.right > regionBox.left &&
                  targetBox.left < regionBox.right,
                scrollLeft: element.scrollLeft,
                scrollWidth: element.scrollWidth,
                clientWidth: element.clientWidth,
              };
            }, mobileFourth.slug);
          };
          let fourthState = await readFourthState();
          for (let attempt = 0; attempt < 20 && !fourthState.visible; attempt += 1) {
            await page.waitForTimeout(100);
            fourthState = await readFourthState();
          }
          assert.ok(
            fourthState.visible,
            `Fourth comparison column did not become visible: ${JSON.stringify(fourthState)}`,
          );
          await captureScreenshot(
            page,
            report,
            'm2-mobile-compare',
            '390x844',
            'viewport-and-touch-emulation',
          );
        });
      },
    );

    await recordCheck(
      report,
      'm2-invalid-compare-and-query-error-retry',
      'Invalid comparison identifiers are normalized away and a failed catalog query recovers through Retry',
      async () => {
        await withPage(activeBrowser, report, 'm2-error-recovery', DESKTOP, async (page) => {
          page.setDefaultTimeout(8_000);
          const baseUrl = builtServer.baseUrl;
          await page.goto(`${baseUrl}/compare/?product=%2Finvalid%2Fslug`, {
            waitUntil: 'networkidle',
          });
          await expect(page.getByRole('heading', { level: 1 })).toHaveText(
            'Add grinders to compare',
          );
          assert.equal(new URL(page.url()).search, '');

          await page.goto(baseUrl, { waitUntil: 'networkidle' });
          let failNextDatabaseRequest = true;
          await page.route('**/data/catalog-*.sqlite*', async (route) => {
            if (failNextDatabaseRequest) {
              failNextDatabaseRequest = false;
              await route.abort();
              return;
            }
            await route.continue();
          });
          report.intentionalFailureActive = true;
          try {
            await page.getByRole('textbox', { name: 'Filter results', exact: true }).fill('Ode');
            await expect(page.locator('[data-query-error]')).toBeVisible({ timeout: 10_000 });
          } finally {
            report.intentionalFailureActive = false;
            await page.unroute('**/data/catalog-*.sqlite*');
          }
          await page.getByRole('button', { name: 'Retry', exact: true }).click();
          const expected = await waitForFilteredCatalog(
            page,
            acceptanceData,
            catalogQuery({ search: 'Ode' }),
          );
          assert.ok(expected.products.some((product) => product.slug === ODE_SLUG));
        });
      },
    );

    await recordCheck(
      report,
      'm2-browser-diagnostics-clean',
      'No unexpected browser errors remain after the M2 scenarios',
      () => {
        const unexpected = report.diagnostics.filter((entry) => !entry.expected);
        assert.deepEqual(unexpected, []);
      },
    );
  } catch (error) {
    recordFailure(
      report,
      'm2-acceptance-prerequisites',
      'Prepared data, built M2 site, static service, and Microsoft Edge are available',
      error,
    );
  } finally {
    report.intentionalFailureActive = false;
    if (browser !== undefined) {
      try {
        await browser.close();
      } catch (error) {
        recordFailure(report, 'm2-cleanup-browser', 'Microsoft Edge closes cleanly', error);
      }
    }
    if (server !== undefined) {
      try {
        await server.close();
      } catch (error) {
        recordFailure(report, 'm2-cleanup-server', 'Static HTTP server closes cleanly', error);
      }
    }
    if (data !== undefined) {
      try {
        data.reader.close();
      } catch (error) {
        recordFailure(report, 'm2-cleanup-reader', 'Prepared reader closes cleanly', error);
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
      process.stderr.write(`Could not write M2 report: ${String(error)}\n`);
      process.exitCode = 1;
    }
    if (report.failures.length > 0) process.exitCode = 1;
  }
}

void main();
