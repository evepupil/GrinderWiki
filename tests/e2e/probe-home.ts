import assert from 'node:assert/strict';
import { expect } from '@playwright/test';
import type { Browser, Locator, Page } from '@playwright/test';
import type { CatalogQuery, ParameterDefinition } from '@wiki-forge/catalog';
import type { AcceptanceData } from './probe-data.js';
import { recordCheck, type M1AcceptanceReport } from './report.js';
import {
  assertCatalogMatches,
  assertSourceEvidence,
  captureScreenshot,
  firstBrand,
  pageQuery,
  visibleSlugs,
  waitForQuery,
  withPage,
} from './probe-support.js';

const DESKTOP = { viewport: { width: 1440, height: 900 }, colorScheme: 'light' as const };
const MOBILE = {
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
};
const DEFAULT_QUERY: CatalogQuery = {
  brands: [],
  includeDiscontinued: false,
  sortKey: 'release_year',
  direction: 'desc',
  page: 1,
  pageSize: 12,
};

function colorLuminance(value: string): number {
  const channels = (value.match(/[\d.]+/g) ?? [])
    .slice(0, 3)
    .map((part) => Number(part) / 255)
    .map((part) => (part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4));
  return 0.2126 * (channels[0] ?? 0) + 0.7152 * (channels[1] ?? 0) + 0.0722 * (channels[2] ?? 0);
}

export async function runHomeProbes(
  browser: Browser,
  baseUrl: string,
  data: AcceptanceData,
  report: M1AcceptanceReport,
): Promise<void> {
  await recordCheck(
    report,
    'desktop-brand-history-refresh-clear',
    'Real brand filters show oracle-matched models/counts and survive reload, back and forward; Clear filters removes them',
    async () => {
      await withPage(browser, report, 'desktop-brand-history', DESKTOP, async (page) => {
        await page.goto(baseUrl, { waitUntil: 'networkidle' });
        await assertCatalogMatches(page, data, DEFAULT_QUERY);
        await captureScreenshot(page, report, 'desktop-home', '1440x900', 'desktop');

        const brand = firstBrand(data);
        await brandCheckbox(page, brand).check();
        const oneBrand = { ...DEFAULT_QUERY, brands: [brand] };
        await waitForQuery(page, oneBrand, data);
        assert.deepEqual(pageQuery(page, data).brands, [brand]);

        const secondBrand = data.reader.manifest.brands.find((item) => item !== brand);
        let laterQuery: CatalogQuery;
        if (secondBrand !== undefined) {
          await brandCheckbox(page, secondBrand).check();
          laterQuery = { ...DEFAULT_QUERY, brands: [brand, secondBrand] };
        } else {
          await page.getByRole('checkbox', { name: /Include discontinued/i }).check();
          laterQuery = { ...oneBrand, includeDiscontinued: true };
        }
        await waitForQuery(page, laterQuery, data);

        await page.reload({ waitUntil: 'networkidle' });
        await waitForQuery(page, laterQuery, data);
        await page.goBack();
        await waitForQuery(page, oneBrand, data);
        await page.goForward();
        await waitForQuery(page, laterQuery, data);

        await clearFilters(page).click();
        const afterClear = pageQuery(page, data);
        assert.equal(afterClear.brands.length, 0);
        assert.equal(afterClear.includeDiscontinued, false);
        await waitForQuery(page, afterClear, data);
      });
    },
  );

  await recordCheck(
    report,
    'desktop-sort-six-next-table-cards',
    'Sorting changes to both directions; page size is six; Next shows the oracle second page; Table/Cards contain identical models',
    async () => {
      await withPage(browser, report, 'desktop-catalog-controls', DESKTOP, async (page) => {
        await page.goto(baseUrl, { waitUntil: 'networkidle' });
        await assertCatalogMatches(page, data, DEFAULT_QUERY);
        const sortControl = page.getByLabel('Sort by');
        const sortOptions = await sortControl.locator('option').evaluateAll((options) =>
          options.map((option) => ({
            value: (option as HTMLOptionElement).value,
            label: option.textContent,
          })),
        );
        const sortable = data.reader.manifest.category.parameters.find(
          (definition) => definition.sortable && definition.type === 'number',
        );
        assert.ok(sortable, 'Category must offer a sortable numeric parameter');
        const low = findSortOption(sortOptions, sortable, 'low to high');
        const high = findSortOption(sortOptions, sortable, 'high to low');
        assert.ok(low, `Sort by ${sortable.label} must expose Low to high`);
        assert.ok(high, `Sort by ${sortable.label} must expose High to low`);

        await sortControl.selectOption(low.value);
        let query: CatalogQuery = { ...DEFAULT_QUERY, sortKey: sortable.key, direction: 'asc' };
        await waitForQuery(page, query, data);
        assert.equal(await sortControl.inputValue(), low.value);
        await sortControl.selectOption(high.value);
        query = { ...query, direction: 'desc' };
        await waitForQuery(page, query, data);
        assert.equal(await sortControl.inputValue(), high.value);

        const pageSize = page.getByLabel('Results per page');
        await pageSize.selectOption('6');
        query = { ...query, page: 1, pageSize: 6 };
        await waitForQuery(page, query, data);
        const firstPageSlugs = await visibleSlugs(page);
        const expectedPageCount = data.reader.query(query);
        assert.ok(
          expectedPageCount.total > 6,
          'Prepared products must contain more than six available results to exercise Next',
        );
        assert.equal(firstPageSlugs.length, 6);

        const next = page.getByRole('button', { name: 'Next page' });
        assert.equal(
          await next.isEnabled(),
          true,
          'Next page must be enabled before the final page',
        );
        await next.click();
        query = { ...query, page: 2 };
        await waitForQuery(page, query, data);
        const secondPageSlugs = await visibleSlugs(page);
        assert.equal(secondPageSlugs.length, 6);
        assert.notDeepEqual(secondPageSlugs, firstPageSlugs);

        await page.getByRole('button', { name: 'Cards', exact: true }).click();
        await assertCatalogMatches(page, data, query);
        assert.equal(
          await page.locator('[data-catalog] table:visible').count(),
          0,
          'Cards mode must hide the table',
        );
        await page.getByRole('button', { name: 'Table', exact: true }).click();
        await assertCatalogMatches(page, data, query);
        assert.ok(
          (await page.locator('[data-catalog] table:visible').count()) > 0,
          'Table mode must render a semantic table',
        );
      });
    },
  );

  await recordCheck(
    report,
    'mobile-filters-touch-and-product-navigation',
    '390x844 touch-emulated Filters opens, brand condition updates actual models, Close returns focus, and product navigation works',
    async () => {
      await withPage(browser, report, 'mobile-filters', MOBILE, async (page) => {
        await page.goto(baseUrl, { waitUntil: 'networkidle' });
        await assertCatalogMatches(page, data, DEFAULT_QUERY);
        await captureScreenshot(
          page,
          report,
          'mobile-home',
          '390x844',
          'viewport-and-touch-emulation',
        );
        const filters = page.getByRole('button', { name: 'Filters', exact: true });
        await filters.click();
        const dialog = page.getByRole('dialog', { name: /Filters/i });
        assert.ok(await dialog.isVisible(), 'Filters must open a mobile dialog');
        const brand = firstBrand(data);
        await brandCheckbox(dialog, brand).check();
        const target = { ...DEFAULT_QUERY, brands: [brand] };
        await waitForQuery(page, target, data);
        await captureScreenshot(
          page,
          report,
          'mobile-filters',
          '390x844',
          'viewport-and-touch-emulation',
        );
        await dialog.getByRole('button', { name: 'Close' }).click();
        await expect(filters).toBeFocused();

        const product = data.reader.query(target).products[0];
        assert.ok(product, `Brand ${brand} must resolve to a real product`);
        const result = page.locator(`[data-product-slug="${product.slug}"]`).first();
        const productLink = result.locator('a[href*="/products/"]').first();
        assert.ok(await productLink.isVisible(), `Result ${product.slug} must have a detail link`);
        await productLink.click();
        await page.waitForURL(`**/products/${product.slug}/`);
        assert.equal(
          (await page.getByRole('heading', { level: 1 }).innerText()).trim(),
          product.model,
        );
      });
    },
  );

  await recordCheck(
    report,
    'mobile-source-dialog-record-and-return-focus',
    'Touch source trigger opens bottom dialog with a real evidence URL and recorded date, then restores trigger focus',
    async () => {
      await withPage(browser, report, 'mobile-source-dialog', MOBILE, async (page) => {
        const product = data.reader
          .query({ ...DEFAULT_QUERY, pageSize: 48 })
          .products.find(
            (item) =>
              item.images.length > 0 &&
              Object.values(item.facts).some((fact) => fact.sources.length > 0),
          );
        assert.ok(product);
        await page.goto(`${baseUrl}/products/${product.slug}/`, { waitUntil: 'networkidle' });
        await captureScreenshot(
          page,
          report,
          'mobile-product',
          '390x844',
          'viewport-and-touch-emulation',
        );
        await assertMobileGroups(page, data, product.slug);
        const trigger = page.locator('[data-source-trigger]').first();
        assert.ok(await trigger.isVisible());
        await trigger.click();
        const dialog = page.getByRole('dialog', { name: /Sources/i });
        assert.ok(await dialog.isVisible(), 'Touch source trigger must open a dialog');
        await assertSourceEvidence(dialog, product);
        await captureScreenshot(
          page,
          report,
          'source-open',
          '390x844',
          'viewport-and-touch-emulation',
        );
        await dialog.getByRole('button', { name: 'Close' }).click();
        await expect(trigger).toBeFocused();
      });
    },
  );

  await recordCheck(
    report,
    'dark-mode-contrast-focus-desktop-mobile',
    'Dark scheme uses a dark surface, readable heading contrast, and visible keyboard focus on desktop and touch-emulated mobile',
    async () => {
      for (const configuration of [
        {
          name: 'desktop',
          options: { viewport: { width: 1440, height: 900 }, colorScheme: 'dark' as const },
          mode: 'desktop' as const,
        },
        {
          name: 'mobile',
          options: { ...MOBILE, colorScheme: 'dark' as const },
          mode: 'viewport-and-touch-emulation' as const,
        },
      ]) {
        await withPage(
          browser,
          report,
          `dark-${configuration.name}`,
          configuration.options,
          async (page) => {
            await page.goto(baseUrl, { waitUntil: 'networkidle' });
            const colors = await page.getByRole('heading', { level: 1 }).evaluate((heading) => ({
              foreground: getComputedStyle(heading).color,
              background: getComputedStyle(document.body).backgroundColor,
            }));
            const foregroundLuminance = colorLuminance(colors.foreground);
            const backgroundLuminance = colorLuminance(colors.background);
            const contrast = {
              ratio:
                (Math.max(foregroundLuminance, backgroundLuminance) + 0.05) /
                (Math.min(foregroundLuminance, backgroundLuminance) + 0.05),
              backgroundLuminance,
            };
            assert.ok(
              contrast.backgroundLuminance < 0.35,
              `${configuration.name} dark surface luminance was ${String(contrast.backgroundLuminance)}`,
            );
            assert.ok(
              contrast.ratio >= 3,
              `${configuration.name} H1 contrast ${contrast.ratio.toFixed(2)}:1 is below 3:1`,
            );
            await page.keyboard.press('Tab');
            const focus = await page.evaluate(() => {
              const element = document.activeElement as HTMLElement | null;
              if (element === null || element === document.body) return null;
              const style = getComputedStyle(element);
              return {
                visible: element.checkVisibility(),
                focusVisible: element.matches(':focus-visible'),
                outline: style.outlineStyle !== 'none' && style.outlineWidth !== '0px',
                shadow: style.boxShadow !== 'none',
                tag: element.tagName,
              };
            });
            assert.ok(
              focus?.visible && focus.focusVisible,
              `${configuration.name} keyboard focus must be visible and focus-visible`,
            );
            assert.ok(
              focus.outline || focus.shadow,
              `${configuration.name} focused control must show an outline or focus ring`,
            );
            if (configuration.name === 'desktop') {
              await captureScreenshot(page, report, 'dark-home', '1440x900', 'desktop');
            }
          },
        );
      }
    },
  );

  await recordCheck(
    report,
    'query-error-retains-results-and-retries',
    'A blocked public SQLite request shows the short error and Retry without replacing existing products; unblocking Retry updates to the brand oracle',
    async () => {
      await withPage(browser, report, 'query-error-retry', DESKTOP, async (page) => {
        await page.goto(baseUrl, { waitUntil: 'networkidle' });
        await assertCatalogMatches(page, data, DEFAULT_QUERY);
        const originalSlugs = await visibleSlugs(page);
        const databasePath = data.reader.manifest.databaseUrl;
        let blocked = true;
        await page.route(
          (url) => {
            const parsed = new URL(url);
            return blocked && parsed.pathname === databasePath;
          },
          (route) => route.abort('failed'),
        );
        report.intentionalFailureActive = true;
        const brand = firstBrand(data);
        await brandCheckbox(page, brand).check();
        const error = page.getByText("Couldn't update the results.", { exact: true });
        await error.waitFor({ state: 'visible', timeout: 12_000 });
        const errorText = await error.innerText();
        assert.ok(
          errorText.length <= 80,
          `Query error should be short, got ${String(errorText.length)} characters`,
        );
        assert.ok(await page.getByRole('button', { name: 'Retry', exact: true }).isVisible());
        assert.deepEqual(
          await visibleSlugs(page),
          originalSlugs,
          'Readable products must remain in place after query failure',
        );
        await captureScreenshot(page, report, 'query-error', '1440x900', 'desktop');

        blocked = false;
        report.intentionalFailureActive = false;
        await page.unrouteAll();
        await page.getByRole('button', { name: 'Retry', exact: true }).click();
        await waitForQuery(page, { ...DEFAULT_QUERY, brands: [brand] }, data);
        assert.notDeepEqual(
          await visibleSlugs(page),
          originalSlugs,
          'Retry must replace the old page with filtered products',
        );
      });
    },
  ).finally(() => {
    report.intentionalFailureActive = false;
  });

  await recordCheck(
    report,
    'nonexistent-brand-url-clear-filters',
    'Direct unknown brand URL resolves to the real zero-result state and Clear filters restores oracle default models',
    async () => {
      await withPage(browser, report, 'nonexistent-brand-url', DESKTOP, async (page) => {
        const absentBrand = 'm1-brand-that-does-not-exist';
        await page.goto(`${baseUrl}/?brand=${encodeURIComponent(absentBrand)}`, {
          waitUntil: 'networkidle',
        });
        await waitForQuery(page, { ...DEFAULT_QUERY, brands: [absentBrand] }, data);
        assert.equal((await visibleSlugs(page)).length, 0);
        assert.ok(
          await page.getByText('No grinders match these filters.', { exact: true }).isVisible(),
        );
        await clearFilters(page).click();
        await waitForQuery(page, DEFAULT_QUERY, data);
        await assertCatalogMatches(page, data, DEFAULT_QUERY);
      });
    },
  );

  await recordCheck(
    report,
    'mobile-320-no-document-overflow',
    'At 320px the home page does not horizontally overflow the viewport',
    async () => {
      await withPage(
        browser,
        report,
        'mobile-320-overflow',
        {
          viewport: { width: 320, height: 844 },
          isMobile: true,
          hasTouch: true,
          deviceScaleFactor: 2,
        },
        async (page) => {
          await page.goto(baseUrl, { waitUntil: 'networkidle' });
          const dimensions = await page.evaluate(() => ({
            viewport: document.documentElement.clientWidth,
            document: document.documentElement.scrollWidth,
            body: document.body.scrollWidth,
          }));
          assert.ok(
            dimensions.document <= 320,
            `Document width ${String(dimensions.document)}px exceeds 320px viewport`,
          );
          assert.ok(
            dimensions.body <= 320,
            `Body width ${String(dimensions.body)}px exceeds 320px viewport`,
          );
        },
      );
    },
  );
}

async function assertMobileGroups(page: Page, data: AcceptanceData, slug: string): Promise<void> {
  const groups = page.locator('[data-parameter-group]');
  const expectedCount = data.reader.manifest.category.groups.length;
  assert.equal(await groups.count(), expectedCount, `${slug} must render every parameter group`);
  if (expectedCount < 2) return;
  const first = groups.nth(0);
  const second = groups.nth(1);
  assert.equal(
    await groupExpanded(first),
    true,
    'First mobile parameter group must start expanded',
  );
  assert.equal(
    await groupExpanded(second),
    false,
    'Later mobile parameter groups must start collapsed',
  );
  const toggle = await groupToggle(second);
  await toggle.click();
  assert.equal(
    await groupExpanded(second),
    true,
    'Tapping a collapsed mobile group must expand it',
  );
}

async function groupExpanded(group: Locator): Promise<boolean> {
  const toggle = await groupToggle(group);
  const expanded = await toggle.getAttribute('aria-expanded');
  if (expanded !== null) return expanded === 'true';
  return toggle.evaluate(
    (element) =>
      element.tagName.toLowerCase() === 'details' && (element as HTMLDetailsElement).open,
  );
}

async function groupToggle(group: Locator): Promise<Locator> {
  if (
    ['BUTTON', 'SUMMARY', 'DETAILS'].includes(
      (await group.evaluate((element) => element.tagName)).toUpperCase(),
    )
  )
    return group;
  const candidate = group
    .locator('button[aria-expanded], [role="button"], summary, details')
    .first();
  assert.ok(
    await candidate.count(),
    'Parameter group must have a keyboard-operable disclosure control',
  );
  return candidate;
}

function brandCheckbox(scope: Page | Locator, brand: string): Locator {
  return scope.getByRole('checkbox', { name: new RegExp(escapeRegExp(brand), 'i') }).first();
}

function clearFilters(page: Page): Locator {
  return page.getByRole('button', { name: 'Clear filters', exact: true }).last();
}

function findSortOption(
  options: readonly { value: string; label: string }[],
  definition: ParameterDefinition,
  direction: 'low to high' | 'high to low',
): { value: string; label: string } | undefined {
  return options.find(
    (option) =>
      option.label.toLocaleLowerCase().includes(definition.label.toLocaleLowerCase()) &&
      option.label.toLocaleLowerCase().includes(direction),
  );
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
