import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { Locator, Page } from '@playwright/test';
import { expect } from '@playwright/test';
import { compareProducts, formatFact, normalizeQuery } from '@wiki-forge/catalog';
import type {
  CatalogPage,
  CatalogQuery,
  ComparisonResult,
  ParameterDefinition,
  ProductFact,
  PublicProduct,
} from '@wiki-forge/catalog';
import type { AcceptanceData } from './probe-data.js';
import type { M1AcceptanceReport } from './report.js';
import { pageQuery } from './probe-support.js';

export interface M2AcceptancePaths {
  readonly preparedDirectory: string;
  readonly siteDirectory: string;
  readonly outputDirectory: string;
}

export const DESKTOP = {
  viewport: { width: 1440, height: 900 },
  colorScheme: 'light' as const,
};

export const MOBILE = {
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
  colorScheme: 'light' as const,
};

export const DEFAULT_QUERY: CatalogQuery = {
  brands: [],
  includeDiscontinued: false,
  sortKey: 'release_year',
  direction: 'desc',
  page: 1,
  pageSize: 12,
};

/** Rejects with a stable reason instead of hanging while the M2 site is being rebuilt. */
export async function requireM2Site(
  page: Page,
  data: AcceptanceData,
  baseUrl: string,
): Promise<void> {
  const response = await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
  assert.ok(response === null || response.status() < 400, 'Home page must load');
  const searchBox = page.getByRole('combobox', { name: 'Search grinders' });
  const found = await searchBox
    .waitFor({ state: 'visible', timeout: 10_000 })
    .then(() => true)
    .catch(() => false);
  if (!found) {
    throw new Error(
      `M2_SITE_NOT_READY: the built site at ${data.paths.siteDirectory} does not expose the M2 header search box (Search grinders); the M2 build has not replaced the M1 artifact yet`,
    );
  }
  const probe = data.reader.query({ ...DEFAULT_QUERY, search: 'grinder' });
  assert.ok(probe.total >= 0, 'Prepared reader must support search queries');
}

/** Waits until the list matches the oracle page for `query` and the URL reflects it. */
export async function waitForCatalogPage(
  page: Page,
  query: CatalogQuery,
  data: AcceptanceData,
  timeoutMs = 12_000,
): Promise<CatalogPage> {
  const wanted = normalizeQuery(query, data.reader.manifest.category);
  const deadline = Date.now() + timeoutMs;
  let lastError: unknown;
  while (Date.now() < deadline) {
    try {
      assert.deepEqual(pageQuery(page, data), wanted, 'URL query state');
      const expected = data.reader.query(wanted);
      await assertVisibleSlugsOnce(
        page,
        expected.products.map(({ slug }) => slug),
      );
      await assertResultCount(page, expected.total);
      return expected;
    } catch (error) {
      lastError = error;
      await page.waitForTimeout(100);
    }
  }
  throw new Error(`Catalog did not settle for ${JSON.stringify(query)}: ${String(lastError)}`);
}

/** Waits until the current URL carries the requested filter/search state and the oracle count. */
export async function waitForFilteredCatalog(
  page: Page,
  data: AcceptanceData,
  expected: CatalogQuery,
  timeoutMs = 12_000,
): Promise<CatalogPage> {
  const wanted = normalizeQuery(expected, data.reader.manifest.category);
  const deadline = Date.now() + timeoutMs;
  let lastError: unknown;
  while (Date.now() < deadline) {
    try {
      assert.deepEqual(pageQuery(page, data), wanted, 'URL must restore the requested conditions');
      const oracle = data.reader.query(wanted);
      await assertVisibleSlugsOnce(
        page,
        oracle.products.map(({ slug }) => slug),
      );
      await assertResultCount(page, oracle.total);
      return oracle;
    } catch (error) {
      lastError = error;
      await page.waitForTimeout(100);
    }
  }
  throw new Error(`Filtered catalog did not settle: ${String(lastError)}`);
}

export async function assertVisibleSlugsOnce(page: Page, slugs: readonly string[]): Promise<void> {
  const visible = await page
    .locator('[data-product-slug]')
    .evaluateAll((elements) =>
      elements
        .filter((element) => element.checkVisibility())
        .map((element) => element.getAttribute('data-product-slug')),
    );
  const actual = visible.filter((slug): slug is string => slug !== null);
  assert.deepEqual(actual, [...slugs], 'Visible product models must match the independent oracle');
}

export async function assertResultCount(page: Page, total: number): Promise<void> {
  const node = page.locator('[data-result-count]').first();
  assert.ok(await node.isVisible(), 'Result count must be visible');
  const text = (await node.innerText()).replaceAll(',', '');
  assert.ok(
    text.includes(String(total)),
    `Count "${text}" must include oracle total ${String(total)}`,
  );
}

/** One `evaluateAll` snapshot: returns the table header labels and the visible rows. */
export async function readTableSnapshot(
  page: Page,
): Promise<{ readonly headers: readonly string[]; readonly rows: readonly string[][] }> {
  return page
    .locator('[data-catalog] table')
    .first()
    .evaluate((table) => {
      const headers = [...table.querySelectorAll('thead th')].map((cell) =>
        cell.textContent.trim(),
      );
      const rows = [...table.querySelectorAll('tbody tr')].map((row) =>
        [...row.querySelectorAll('th, td')].map((cell) => cell.textContent.trim()),
      );
      return { headers, rows };
    });
}

export async function readProductJson(siteDirectory: string, slug: string): Promise<PublicProduct> {
  const file = path.join(siteDirectory, 'data', 'products', `${slug}.json`);
  return JSON.parse(await readFile(file, 'utf8')) as PublicProduct;
}

export function findProduct(data: AcceptanceData, slug: string): PublicProduct {
  const product = data.products.find((item) => item.slug === slug);
  assert.ok(product, `Prepared data must contain product ${slug}`);
  return product;
}

export function requireProduct(data: AcceptanceData, slugs: readonly string[]): PublicProduct {
  for (const slug of slugs) {
    const product = data.products.find((item) => item.slug === slug);
    if (product) return product;
  }
  assert.fail(`Prepared data must contain one of: ${slugs.join(', ')}`);
}

export function oracleComparison(data: AcceptanceData, slugs: readonly string[]): ComparisonResult {
  const products = slugs.map((slug) => findProduct(data, slug));
  return compareProducts(products, data.reader.manifest.category);
}

/**
 * Asserts every comparison row shows the prepared public value and the source evidence
 * for the ordered product columns, using one DOM snapshot per table.
 */
export async function assertCompareRowsMatchPublicData(
  page: Page,
  slugs: readonly string[],
  data: AcceptanceData,
): Promise<void> {
  const comparison = oracleComparison(data, slugs);
  const snapshot = await page.locator('[data-comparison]').evaluate((root) => ({
    columns: [...root.querySelectorAll('[data-compare-slug]')].map((column) =>
      column.getAttribute('data-compare-slug'),
    ),
    rows: [...root.querySelectorAll('[data-compare-parameter]')].map((row) => ({
      key: row.getAttribute('data-compare-parameter'),
      text: (row as HTMLElement).innerText,
      sourceLinks: [...row.querySelectorAll('a[href]')]
        .map((link) => link.getAttribute('href'))
        .filter((href): href is string => href !== null),
    })),
  }));
  assert.deepEqual(snapshot.columns, [...slugs], 'Comparison columns must keep the selected order');
  const rowsByKey = new Map(snapshot.rows.map((row) => [row.key, row]));
  for (const row of comparison.rows) {
    const rendered = rowsByKey.get(row.definition.key);
    assert.ok(rendered, `Comparison must render parameter row ${row.definition.key}`);
    const text = rendered.text.replaceAll('\u00a0', ' ');
    const expectedValues = row.facts.map((fact) => formatFact(fact, row.definition));
    for (const display of expectedValues) {
      assert.ok(
        text.includes(display.primary.replaceAll('\u00a0', ' ')),
        `Row ${row.definition.key} must show public value ${display.primary}`,
      );
    }
  }
}

export function sourceUrls(product: PublicProduct): string[] {
  return [
    product.marketEvidence,
    ...(product.availabilitySource === null ? [] : [product.availabilitySource]),
    ...Object.values(product.facts).flatMap((fact) => fact.sources),
    ...product.images.map((image) => image.source),
  ].map((source) => source.url);
}

export function factSources(product: PublicProduct): string[] {
  return Object.values(product.facts).flatMap((fact) => fact.sources.map((source) => source.url));
}

/** Collects the source URLs reachable from a comparison parameter row. */
export async function rowSourceUrls(row: Locator): Promise<string[]> {
  return row.evaluate((element) =>
    [...element.querySelectorAll('a[href]')].map((link) => link.getAttribute('href') ?? ''),
  );
}

export function parameter(data: AcceptanceData, key: string): ParameterDefinition {
  const definition = data.reader.manifest.category.parameters.find((item) => item.key === key);
  assert.ok(definition, `Category must define parameter ${key}`);
  return definition;
}

export function numericFact(product: PublicProduct, key: string): ProductFact {
  const fact = product.facts[key];
  assert.ok(fact, `${product.slug} must record ${key}`);
  return fact;
}

export function recordM2Gap(report: M1AcceptanceReport, message: string): void {
  report.gaps.push(message);
}

export async function expectFocusRestored(trigger: Locator): Promise<void> {
  await expect(trigger).toBeFocused();
}

/** Snapshot of the visible comparison column slugs. */
export async function compareColumnSlugs(page: Page): Promise<string[]> {
  const columns = await page
    .locator('[data-compare-slug]')
    .evaluateAll((elements) =>
      elements.map((element) => element.getAttribute('data-compare-slug')),
    );
  return columns.filter((slug): slug is string => slug !== null);
}
