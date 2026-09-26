import assert from 'node:assert/strict';
import { access } from 'node:fs/promises';
import path from 'node:path';
import type { Browser, Page } from '@playwright/test';
import type { CatalogQuery, PublicProduct } from '@wiki-forge/catalog';
import type { AcceptanceData } from './probe-data.js';
import { recordCheck, type M1AcceptanceReport } from './report.js';
import {
  assertCatalogMatches,
  assertProductFacts,
  expectedQuery,
  withPage,
} from './probe-support.js';

const DEFAULT_QUERY: CatalogQuery = {
  brands: [],
  includeDiscontinued: false,
  sortKey: 'release_year',
  direction: 'desc',
  page: 1,
  pageSize: 12,
};

export async function runStaticProbes(
  browser: Browser,
  baseUrl: string,
  data: AcceptanceData,
  report: M1AcceptanceReport,
): Promise<void> {
  await recordCheck(
    report,
    'built-product-pages-match-manifest',
    `${String(data.reader.manifest.productCount)} static detail pages matching public products`,
    () => {
      const expectedSlugs = data.products
        .map(({ slug }) => slug)
        .sort((a, b) => a.localeCompare(b, 'en-US'));
      assert.deepEqual(data.productPageSlugs, expectedSlugs);
    },
  );

  await recordCheck(
    report,
    'javascript-disabled-home',
    'Home lists the independent public default page without JavaScript',
    async () => {
      await withPage(
        browser,
        report,
        'javascript-disabled-home',
        { javaScriptEnabled: false, viewport: { width: 1440, height: 900 } },
        async (page) => {
          await page.goto(baseUrl, { waitUntil: 'networkidle' });
          assert.match(
            (await page.getByRole('heading', { level: 1 }).innerText()).trim(),
            /^Coffee grinders(?:\s|$)/,
          );
          await assertCatalogMatches(page, data, expectedQuery(DEFAULT_QUERY, data));
        },
      );
    },
  );

  for (const product of data.products.slice(0, 2)) {
    await recordCheck(
      report,
      `javascript-disabled-product-${product.slug}`,
      `Static detail shows complete ${product.model}, all category facts and its official image with JavaScript disabled`,
      async () => {
        await withPage(
          browser,
          report,
          `javascript-disabled-product-${product.slug}`,
          { javaScriptEnabled: false, viewport: { width: 1440, height: 900 } },
          async (page) => {
            const pagePath = path.join(
              data.paths.siteDirectory,
              'products',
              product.slug,
              'index.html',
            );
            await access(pagePath);
            await page.goto(`${baseUrl}/products/${encodeURIComponent(product.slug)}/`, {
              waitUntil: 'networkidle',
            });
            await assertProductFacts(page, product, data.reader.manifest.category.parameters);
            await assertJsonAndImages(baseUrl, page, product);
          },
        );
      },
    );
  }
}

async function assertJsonAndImages(
  baseUrl: string,
  page: Page,
  product: PublicProduct,
): Promise<void> {
  const jsonResponse = await fetch(
    `${baseUrl}/data/products/${encodeURIComponent(product.slug)}.json`,
  );
  assert.equal(jsonResponse.status, 200, `Public JSON for ${product.slug} must be accessible`);
  assert.match(jsonResponse.headers.get('content-type') ?? '', /application\/json/i);
  const json: unknown = await jsonResponse.json();
  assert.ok(isRecord(json));
  assert.equal(json['slug'], product.slug);
  assert.equal(json['model'], product.model);
  assert.equal(json['brand'], product.brand);
  assert.deepEqual(json['facts'], product.facts);
  assert.ok(product.images.length > 0, `${product.slug} must have a real public image`);

  const urls = [...new Set(product.images.flatMap((image) => [image.url, image.thumbnailUrl]))];
  for (const imageUrl of urls) {
    const response = await fetch(new URL(imageUrl, baseUrl));
    assert.equal(response.status, 200, `Public image ${imageUrl} must be accessible`);
    assert.match(response.headers.get('content-type') ?? '', /^image\/webp(?:;|$)/i);
    const bytes = new Uint8Array(await response.arrayBuffer());
    assert.ok(bytes.byteLength > 12, `Public image ${imageUrl} must not be empty`);
    assert.equal(new TextDecoder().decode(bytes.slice(0, 4)), 'RIFF');
    assert.equal(new TextDecoder().decode(bytes.slice(8, 12)), 'WEBP');
  }
  const firstImage = product.images[0];
  assert.ok(firstImage);
  const renderedImage = page.locator(`img[src="${firstImage.url}"]`).first();
  assert.ok(await renderedImage.isVisible(), `Detail must render real image ${firstImage.url}`);
  const naturalWidth = await renderedImage.evaluate(
    (image) => (image as HTMLImageElement).naturalWidth,
  );
  assert.ok(naturalWidth > 0, `Rendered image ${firstImage.url} must decode in the browser`);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
