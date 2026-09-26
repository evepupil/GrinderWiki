import { bytesToBase64, fetchAsset, type AssetBudget, ShareAssetError } from './assets.js';
import { validateAssetPath } from './selection.js';
import type { ComparisonCard, ProductDocument, ProductFactDocument, WorkerEnv } from './types.js';

const FACT_PRIORITY: readonly [string, string][] = [
  ['weight', 'Weight'],
  ['burr_diameter', 'Burr diameter'],
  ['capacity', 'Capacity'],
  ['grinder_type', 'Grinder type'],
  ['burr_shape', 'Burr shape'],
  ['power', 'Power'],
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function asFact(value: unknown): ProductFactDocument | null {
  if (!isRecord(value) || !Object.hasOwn(value, 'value')) return null;
  return {
    value: value['value'],
    ...(Object.hasOwn(value, 'unit') ? { unit: value['unit'] } : {}),
  };
}

export function parseProductDocument(bytes: Uint8Array, expectedSlug: string): ProductDocument {
  let parsed: unknown;
  try {
    parsed = JSON.parse(new TextDecoder().decode(bytes)) as unknown;
  } catch {
    throw new ShareAssetError('invalid', 'Product data is not valid JSON');
  }
  if (!isRecord(parsed)) throw new ShareAssetError('invalid', 'Product data is invalid');

  const slug = parsed['slug'];
  const brand = parsed['brand'];
  const model = parsed['model'];
  const imagesValue = parsed['images'];
  const factsValue = parsed['facts'];
  if (
    slug !== expectedSlug ||
    !isNonEmptyString(brand) ||
    !isNonEmptyString(model) ||
    !Array.isArray(imagesValue) ||
    !isRecord(factsValue)
  ) {
    throw new ShareAssetError('invalid', 'Product data is invalid');
  }

  const images = imagesValue.flatMap((image): ProductDocument['images'][number][] => {
    if (!isRecord(image)) return [];
    return [
      {
        ...(Object.hasOwn(image, 'url') ? { url: image['url'] } : {}),
        ...(Object.hasOwn(image, 'thumbnailUrl') ? { thumbnailUrl: image['thumbnailUrl'] } : {}),
      },
    ];
  });
  const facts: Record<string, ProductFactDocument> = {};
  for (const [key, value] of Object.entries(factsValue)) {
    const fact = asFact(value);
    if (fact !== null) facts[key] = fact;
  }

  return { slug, brand, model, images, facts };
}

function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return '';
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(value);
}

function formatFactValue(fact: ProductFactDocument): string {
  const value = fact.value;
  const unit = typeof fact.unit === 'string' && fact.unit.length > 0 ? ` ${fact.unit}` : '';
  if (typeof value === 'number') return `${formatNumber(value)}${unit}`;
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value === 'string') return value.trim().slice(0, 96);
  if (Array.isArray(value)) {
    return value
      .filter((entry): entry is string => typeof entry === 'string')
      .join(', ')
      .slice(0, 96);
  }
  if (isRecord(value) && typeof value['min'] === 'number' && typeof value['max'] === 'number') {
    return `${formatNumber(value['min'])} - ${formatNumber(value['max'])}${unit}`;
  }
  return '';
}

function fallbackLabel(key: string): string {
  return key.replaceAll('_', ' ').replace(/\b[a-z]/g, (letter) => letter.toUpperCase());
}

function shareImagePath(image: ProductDocument['images'][number]): string {
  if (typeof image.thumbnailUrl !== 'string') {
    throw new ShareAssetError('invalid', 'Product image is invalid');
  }
  const match = /^\/media\/([a-f0-9]{64})-thumb\.webp$/.exec(image.thumbnailUrl);
  const hash = match?.[1];
  if (hash === undefined) throw new ShareAssetError('invalid', 'Product image is invalid');
  const path = `/media/${hash}-share.png`;
  if (validateAssetPath(path) === null) {
    throw new ShareAssetError('invalid', 'Product image is invalid');
  }
  return path;
}

function comparisonFacts(product: ProductDocument): ComparisonCard['facts'] {
  const selected = new Set<string>();
  const facts: ComparisonCard['facts'][number][] = [];
  const add = (key: string, label: string): void => {
    if (selected.has(key)) return;
    const fact = product.facts[key];
    if (fact === undefined) return;
    const value = formatFactValue(fact);
    if (value.length === 0) return;
    selected.add(key);
    facts.push({ label, value });
  };

  for (const [key, label] of FACT_PRIORITY) add(key, label);
  for (const [key] of Object.entries(product.facts)) {
    if (facts.length >= 3) break;
    add(key, fallbackLabel(key));
  }
  return facts.slice(0, 3);
}

export async function loadProduct(
  env: WorkerEnv,
  requestUrl: string,
  slug: string,
  budget: AssetBudget,
): Promise<ProductDocument> {
  const path = `/data/products/${slug}.json`;
  const bytes = await fetchAsset(env, requestUrl, path, 64 * 1024, budget);
  return parseProductDocument(bytes, slug);
}

export async function loadComparisonCards(
  env: WorkerEnv,
  requestUrl: string,
  slugs: readonly string[],
  budget: AssetBudget,
): Promise<readonly ComparisonCard[]> {
  const products = await Promise.all(
    slugs.map((slug) => loadProduct(env, requestUrl, slug, budget)),
  );
  return Promise.all(
    products.map(async (product) => {
      let imageDataUrl = '';
      const image = product.images[0];
      if (image !== undefined) {
        const validPath = shareImagePath(image);
        try {
          const bytes = await fetchAsset(env, requestUrl, validPath, 1024 * 1024, budget);
          imageDataUrl = `data:image/png;base64,${bytesToBase64(bytes)}`;
        } catch (error) {
          if (!(error instanceof ShareAssetError) || error.kind !== 'not-found') throw error;
        }
      }
      return {
        brand: product.brand,
        model: product.model,
        imageDataUrl,
        facts: comparisonFacts(product),
      };
    }),
  );
}

export async function loadProducts(
  env: WorkerEnv,
  requestUrl: string,
  slugs: readonly string[],
  budget: AssetBudget,
): Promise<readonly ProductDocument[]> {
  return Promise.all(slugs.map((slug) => loadProduct(env, requestUrl, slug, budget)));
}
