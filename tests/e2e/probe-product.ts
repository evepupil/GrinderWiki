import assert from 'node:assert/strict';
import { expect } from '@playwright/test';
import type { Browser } from '@playwright/test';
import type { AcceptanceData } from './probe-data.js';
import { recordCheck, type M1AcceptanceReport } from './report.js';
import {
  assertProductFacts,
  captureScreenshot,
  expectedVisibleProduct,
  withPage,
} from './probe-support.js';

const DESKTOP = { viewport: { width: 1440, height: 900 }, colorScheme: 'light' as const };
export async function runProductProbes(
  browser: Browser,
  baseUrl: string,
  data: AcceptanceData,
  report: M1AcceptanceReport,
): Promise<void> {
  const product = expectedVisibleProduct(data);
  await recordCheck(
    report,
    `desktop-product-and-gallery-${product.slug}`,
    `Detail for ${product.brand} ${product.model} includes every parameter, the genuine official image, and a keyboard-focus-restoring enlarged gallery`,
    async () => {
      await withPage(browser, report, 'desktop-product-gallery', DESKTOP, async (page) => {
        await page.goto(`${baseUrl}/products/${product.slug}/`, { waitUntil: 'networkidle' });
        await assertProductFacts(page, product, data.reader.manifest.category.parameters);
        const officialLink = page.getByRole('link', { name: 'Official product page', exact: true });
        assert.equal(await officialLink.getAttribute('href'), product.officialUrl);
        const dataLink = page.getByRole('link', { name: 'Product data' });
        assert.equal(await dataLink.getAttribute('href'), `/data/products/${product.slug}.json`);
        await captureScreenshot(page, report, 'desktop-product', '1440x900', 'desktop');

        const trigger = page.getByRole('button', { name: 'View larger image' });
        assert.ok(await trigger.isVisible());
        await trigger.click();
        const dialog = page.getByRole('dialog', { name: product.model });
        assert.ok(await dialog.isVisible(), 'Gallery must open a named image dialog');
        const image = dialog.locator('img').first();
        assert.equal(await image.getAttribute('src'), product.images[0]?.url);
        assert.ok(
          await image.evaluate((element) => (element as HTMLImageElement).naturalWidth > 0),
        );
        await captureScreenshot(page, report, 'gallery-open', '1440x900', 'desktop');
        await dialog.getByRole('button', { name: 'Close' }).click();
        await expect(trigger).toBeFocused();
      });
    },
  );

  await recordCheck(
    report,
    'product-detail-320-no-document-overflow',
    `Detail for ${product.model} fits a 320px viewport without whole-page horizontal overflow`,
    async () => {
      await withPage(
        browser,
        report,
        'product-320-overflow',
        {
          viewport: { width: 320, height: 844 },
          isMobile: true,
          hasTouch: true,
          deviceScaleFactor: 2,
        },
        async (page) => {
          await page.goto(`${baseUrl}/products/${product.slug}/`, { waitUntil: 'networkidle' });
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
