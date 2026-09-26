import { describe, expect, it } from 'vitest';
import {
  createAssetBudget,
  fetchAsset,
  MAX_PRODUCT_BYTES,
  ShareAssetError,
  type AssetBudget,
} from '../../apps/share-worker/src/assets.js';
import { parseProductDocument } from '../../apps/share-worker/src/products.js';
import { parseSelection, validateAssetPath } from '../../apps/share-worker/src/selection.js';
import { buildComparisonSvg } from '../../apps/share-worker/src/svg.js';
import type { ComparisonCard } from '../../apps/share-worker/src/types.js';

type TestWorkerEnv = Parameters<typeof fetchAsset>[0];

function workerEnv(fetcher: TestWorkerEnv['ASSETS']['fetch']): TestWorkerEnv {
  return {
    ASSETS: {
      fetch: fetcher,
    },
  };
}

function budget(overrides: Partial<AssetBudget> = {}): AssetBudget {
  return { ...createAssetBudget(), ...overrides };
}

describe('share worker selection and assets', () => {
  it('keeps two to four distinct product slugs in URL order', () => {
    expect(parseSelection('?product=first&product=second')).toEqual({
      ok: true,
      slugs: ['first', 'second'],
    });
    expect(parseSelection('?product=third&product=first&product=second&product=fourth')).toEqual({
      ok: true,
      slugs: ['third', 'first', 'second', 'fourth'],
    });
    expect(parseSelection('?product=first&product=second&product=first')).toEqual({
      ok: true,
      slugs: ['first', 'second'],
    });
  });

  it('rejects invalid selection counts and slugs', () => {
    expect(parseSelection('')).toMatchObject({ ok: false, reason: 'count' });
    expect(parseSelection('?product=one')).toMatchObject({ ok: false, reason: 'count' });
    expect(
      parseSelection('?product=one&product=two&product=three&product=four&product=five'),
    ).toMatchObject({
      ok: false,
      reason: 'count',
    });
    expect(parseSelection('?product=one&product=bad%2Fslug')).toMatchObject({
      ok: false,
      reason: 'slug',
    });
  });

  it('only accepts same-origin published product and media paths', () => {
    expect(validateAssetPath('/data/products/first.json')).toBe('/data/products/first.json');
    expect(validateAssetPath(`/media/${'a'.repeat(64)}-thumb.webp`)).toBe(
      `/media/${'a'.repeat(64)}-thumb.webp`,
    );
    for (const candidate of [
      'https://evil.example/image.webp',
      '//evil.example/image.webp',
      '/data/products/../secret.json',
      '/data/products/first%2Fsecret.json',
      '/data/products/first.json?download=1',
      '/data/products/first.json#fragment',
      '\\data\\products\\first.json',
      '/media/not-a-digest.webp',
    ]) {
      expect(validateAssetPath(candidate)).toBeNull();
    }
  });

  it('rejects malformed JSON and a document for the wrong requested slug', () => {
    expect(() => parseProductDocument(new TextEncoder().encode('{'), 'first')).toThrow(
      ShareAssetError,
    );
    const document = new TextEncoder().encode(
      JSON.stringify({ slug: 'second', brand: 'Brand', model: 'Model', images: [], facts: {} }),
    );
    expect(() => parseProductDocument(document, 'first')).toThrow(/invalid/i);
  });

  it('bounds asset reads and rejects expired budgets before fetching', async () => {
    let cancelled = false;
    const oversized = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(MAX_PRODUCT_BYTES + 1));
      },
      cancel() {
        cancelled = true;
      },
    });
    const env = workerEnv(() => Promise.resolve(new Response(oversized, { status: 200 })));
    await expect(
      fetchAsset(
        env,
        'http://worker.test/share/compare.png',
        '/data/products/first.json',
        MAX_PRODUCT_BYTES,
        budget(),
      ),
    ).rejects.toMatchObject({ kind: 'too-large' });
    expect(cancelled).toBe(true);

    let called = false;
    const expiredEnv = workerEnv(() => {
      called = true;
      return Promise.resolve(new Response('unexpected'));
    });
    await expect(
      fetchAsset(
        expiredEnv,
        'http://worker.test/share/compare.png',
        '/data/products/first.json',
        MAX_PRODUCT_BYTES,
        budget({ deadline: Date.now() - 1 }),
      ),
    ).rejects.toMatchObject({ kind: 'timeout' });
    expect(called).toBe(false);
  });

  it('escapes SVG text and emits the fixed share image canvas', () => {
    const card: ComparisonCard = {
      brand: '<Brand & unsafe>',
      model: 'Model "quoted"',
      imageDataUrl: '',
      facts: [{ label: 'Weight', value: '<500 g>' }],
    };
    const svg = buildComparisonSvg([card, { ...card, model: 'Second' }]);
    expect(svg).toContain('width="1200" height="630"');
    expect(svg).toContain('&lt;Brand &amp; unsafe&gt;');
    expect(svg).toContain('Model &quot;quoted&quot;');
    expect(svg).not.toContain('<Brand & unsafe>');
  });
});
