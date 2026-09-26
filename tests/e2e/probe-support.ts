import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import type { Browser, BrowserContextOptions, CDPSession, Locator, Page } from '@playwright/test';
import { formatFact, normalizeQuery, queryFromSearch } from '@wiki-forge/catalog';
import type { CatalogQuery, ParameterDefinition, PublicProduct } from '@wiki-forge/catalog';
import type { AcceptanceData } from './probe-data.js';
import type { M1AcceptanceReport, ScreenshotRecord } from './report.js';

const CRITICAL_RESOURCE_TYPES = new Set([
  'document',
  'fetch',
  'font',
  'image',
  'script',
  'stylesheet',
  'xhr',
]);
const HYDRATION_WARNING = /hydration|hydrate|did not match|server html|server-rendered html/i;
const touchSessions = new WeakMap<Page, CDPSession>();

export function watchPage(page: Page, scenario: string, report: M1AcceptanceReport): void {
  page.on('pageerror', (error) => {
    report.diagnostics.push({ scenario, kind: 'pageerror', message: error.message });
  });
  page.on('console', (message) => {
    if (message.type() !== 'error' && message.type() !== 'warning') return;
    const text = message.text();
    if (HYDRATION_WARNING.test(text)) {
      report.diagnostics.push({ scenario, kind: 'hydration-warning', message: text });
    }
    if (message.type() === 'error') {
      report.diagnostics.push({
        scenario,
        kind: 'console-error',
        message: text,
        expected:
          report.intentionalFailureActive && /sqlite|database|query|fetch|^xOpen$/i.test(text),
      });
    }
  });
  page.on('requestfailed', (request) => {
    if (!CRITICAL_RESOURCE_TYPES.has(request.resourceType())) return;
    const isDatabase = /\/data\/catalog-[a-f0-9]{64}\.sqlite(?:\?|$)/i.test(request.url());
    report.diagnostics.push({
      scenario,
      kind: 'request-failed',
      message: request.failure()?.errorText ?? 'request failed',
      url: request.url(),
      resourceType: request.resourceType(),
      expected: report.intentionalFailureActive && isDatabase,
    });
  });
  page.on('response', (response) => {
    if (response.status() < 400 || !CRITICAL_RESOURCE_TYPES.has(response.request().resourceType()))
      return;
    const isDatabase = /\/data\/catalog-[a-f0-9]{64}\.sqlite(?:\?|$)/i.test(response.url());
    report.diagnostics.push({
      scenario,
      kind: 'request-failed',
      message: `HTTP ${String(response.status())}`,
      url: response.url(),
      resourceType: response.request().resourceType(),
      expected: report.intentionalFailureActive && isDatabase,
    });
  });
}

export async function withPage(
  browser: Browser,
  report: M1AcceptanceReport,
  scenario: string,
  options: BrowserContextOptions,
  run: (page: Page) => Promise<void>,
): Promise<void> {
  const context = await browser.newContext(options);
  try {
    const page = await context.newPage();
    watchPage(page, scenario, report);
    await run(page);
  } finally {
    await context.close();
  }
}

export async function captureScreenshot(
  page: Page,
  report: M1AcceptanceReport,
  name: string,
  viewport: string,
  mode: ScreenshotRecord['mode'],
): Promise<void> {
  await mkdir(report.runtime.outputDirectory, { recursive: true });
  const screenshotPath = path.join(report.runtime.outputDirectory, `${name}.png`);
  const overlayOpen = (await page.getByRole('dialog').count()) > 0;
  await page.screenshot({ path: screenshotPath, fullPage: !overlayOpen, animations: 'disabled' });
  if (mode === 'viewport-and-touch-emulation') {
    let session = touchSessions.get(page);
    if (!session) {
      session = await page.context().newCDPSession(page);
      touchSessions.set(page, session);
    }
    await session.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
    await page.waitForFunction(() => matchMedia('(pointer: coarse)').matches);
  }
  report.screenshots.push({ name, path: screenshotPath, viewport, realDevice: false, mode });
}

export function expectedQuery(query: CatalogQuery, data: AcceptanceData): CatalogQuery {
  return normalizeQuery(query, data.reader.manifest.category);
}

export function pageQuery(page: Page, data: AcceptanceData): CatalogQuery {
  return queryFromSearch(new URL(page.url()).search, data.reader.manifest.category);
}

export async function waitForQuery(
  page: Page,
  query: CatalogQuery,
  data: AcceptanceData,
  timeoutMs = 12_000,
): Promise<void> {
  const wanted = expectedQuery(query, data);
  const deadline = Date.now() + timeoutMs;
  let lastError: unknown;
  while (Date.now() < deadline) {
    try {
      assert.deepEqual(pageQuery(page, data), wanted, 'URL query state');
      await assertCatalogMatches(page, data, wanted);
      return;
    } catch (error) {
      lastError = error;
      await page.waitForTimeout(100);
    }
  }
  throw new Error(`Catalog did not settle to ${JSON.stringify(wanted)}: ${String(lastError)}`);
}

export async function assertCatalogMatches(
  page: Page,
  data: AcceptanceData,
  requiredQuery?: CatalogQuery,
): Promise<void> {
  const query = pageQuery(page, data);
  if (requiredQuery !== undefined) {
    assert.deepEqual(
      query,
      expectedQuery(requiredQuery, data),
      'URL did not restore requested conditions',
    );
  }
  const expected = data.reader.query(query);
  const allEntries = await page.locator('[data-product-slug]').evaluateAll((elements) =>
    elements
      .filter((element) => element.checkVisibility())
      .map((element) => ({
        slug: element.getAttribute('data-product-slug'),
        text: (element as HTMLElement).innerText,
      })),
  );
  const actualSlugs: string[] = [];
  const actualText = new Map<string, string>();
  for (const entry of allEntries) {
    const slug = entry.slug;
    assert.ok(slug, 'Visible product result must expose data-product-slug');
    actualSlugs.push(slug);
    actualText.set(slug, entry.text);
  }
  assert.deepEqual(
    actualSlugs,
    expected.products.map(({ slug }) => slug),
    `Visible product models for query ${JSON.stringify(query)}`,
  );
  const productsBySlug = new Map(data.products.map((product) => [product.slug, product]));
  for (const product of expected.products) {
    const text = actualText.get(product.slug) ?? '';
    assert.ok(
      text.includes(product.model),
      `Result ${product.slug} must show full model ${product.model}`,
    );
    assert.equal(productsBySlug.get(product.slug)?.model, product.model);
  }

  const countNode = page.locator('[data-result-count]').first();
  assert.ok(await countNode.isVisible(), 'Result count must be visible');
  const countText = (await countNode.innerText()).replaceAll(',', '');
  assert.ok(
    countText.includes(String(expected.total)),
    `Result count text "${countText}" must include independent total ${String(expected.total)}`,
  );
}

export async function assertProductFacts(
  page: Page,
  product: PublicProduct,
  parameters: readonly ParameterDefinition[],
): Promise<void> {
  const detail = page.locator('[data-product-detail]');
  assert.ok(await detail.isVisible(), 'Product page must expose data-product-detail');
  const heading = await page.getByRole('heading', { level: 1 }).innerText();
  assert.equal(heading.trim(), product.model, 'H1 must contain the complete model');
  assert.ok(
    (await detail.innerText()).includes(product.brand),
    `Detail must show brand ${product.brand}`,
  );

  for (const definition of parameters) {
    const row = detail.locator(`[data-parameter-key="${definition.key}"]`);
    assert.equal(await row.count(), 1, `Parameter ${definition.key} must be rendered exactly once`);
    const text = normalizeText(await row.innerText());
    const display = formatFact(product.facts[definition.key], definition);
    assert.ok(
      text.includes(normalizeText(display.primary)),
      `${definition.key} must show its sourced value`,
    );
    if (display.secondary !== null) {
      assert.ok(
        text.includes(normalizeText(display.secondary)),
        `${definition.key} must show its metric value`,
      );
    }
  }
}

export async function assertSourceEvidence(dialog: Locator, product: PublicProduct): Promise<void> {
  const evidence = [
    product.marketEvidence,
    ...(product.availabilitySource === null ? [] : [product.availabilitySource]),
    ...Object.values(product.facts).flatMap((fact) => fact.sources),
    ...product.images.map((image) => image.source),
  ];
  const links = dialog.getByRole('link', { name: 'Open source', exact: true });
  assert.ok((await links.count()) > 0, 'Source panel must expose at least one external source URL');
  let matched = false;
  for (let index = 0; index < (await links.count()); index += 1) {
    const link = links.nth(index);
    const article = link.locator('xpath=ancestor::article[1]');
    const href = await link.getAttribute('href');
    const recordedAt = await article.locator('time').getAttribute('datetime');
    if (evidence.some((source) => source.url === href && source.retrievedAt === recordedAt)) {
      matched = true;
      break;
    }
  }
  assert.ok(matched, 'Displayed source URL and recorded date must match prepared public evidence');
}

export function normalizeText(text: string): string {
  return text.replaceAll('\u00a0', ' ').replace(/\s+/g, ' ').trim();
}

export function expectedVisibleProduct(data: AcceptanceData): PublicProduct {
  const product = data.products.find(
    (item) =>
      item.images.length > 0 && Object.values(item.facts).some((fact) => fact.sources.length > 0),
  );
  assert.ok(product, 'At least one product with a real image and sourced facts is required');
  return product;
}

export function firstBrand(data: AcceptanceData): string {
  const preferred = data.reader.manifest.brands.find(
    (brand) => brand.toLocaleLowerCase() === 'fellow',
  );
  const brand = preferred ?? data.reader.manifest.brands[0];
  assert.ok(brand, 'Prepared manifest must contain at least one brand');
  return brand;
}

export async function visibleSlugs(page: Page): Promise<string[]> {
  const nodes = page.locator('[data-product-slug]');
  const slugs: string[] = [];
  for (let index = 0; index < (await nodes.count()); index += 1) {
    const node = nodes.nth(index);
    if (await node.isVisible()) {
      const slug = await node.getAttribute('data-product-slug');
      if (slug !== null) slugs.push(slug);
    }
  }
  return slugs;
}
