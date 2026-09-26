import { createAssetBudget, ShareAssetError } from './assets.js';
import { loadComparisonCards, loadProducts } from './products.js';
import { buildComparisonSvg } from './svg.js';
import { parseSelection } from './selection.js';
import { renderComparisonPng } from './render.js';
import type { WorkerEnv } from './types.js';

const SHARE_PATH = '/share/compare.png';
const COMPARE_PATH = '/compare/';

function errorResponse(status: number, message: string, headers?: HeadersInit): Response {
  const responseHeaders = new Headers(headers);
  responseHeaders.set('Cache-Control', 'no-store');
  responseHeaders.set('Content-Type', 'text/plain; charset=utf-8');
  return new Response(message, {
    status,
    headers: responseHeaders,
  });
}

function htmlEscape(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}

function selectionQuery(slugs: readonly string[]): string {
  const parameters = new URLSearchParams();
  for (const slug of slugs) parameters.append('product', slug);
  return parameters.toString();
}

async function handleShare(request: Request, env: WorkerEnv): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return errorResponse(405, 'Method not allowed', { Allow: 'GET, HEAD' });
  }
  const selection = parseSelection(new URL(request.url).searchParams);
  if (!selection.ok) return errorResponse(400, 'Select 2 to 4 products');

  try {
    const budget = createAssetBudget();
    const cards = await loadComparisonCards(env, request.url, selection.slugs, budget);
    const svg = buildComparisonSvg(cards, {
      ...(env.SITE_NAME === undefined ? {} : { siteName: env.SITE_NAME }),
      ...(env.PRODUCT_NAME_PLURAL === undefined
        ? {}
        : { productNamePlural: env.PRODUCT_NAME_PLURAL }),
    });
    const png = await renderComparisonPng(svg);
    const pngBuffer = new ArrayBuffer(png.byteLength);
    new Uint8Array(pngBuffer).set(png);
    return new Response(request.method === 'HEAD' ? null : pngBuffer, {
      headers: {
        'Cache-Control': 'public, max-age=300, s-maxage=300',
        'Content-Length': String(png.byteLength),
        'Content-Type': 'image/png',
      },
    });
  } catch (error) {
    if (error instanceof ShareAssetError && error.kind === 'not-found') {
      return errorResponse(404, 'Selected product was not found');
    }
    if (error instanceof ShareAssetError && error.kind === 'timeout') {
      return errorResponse(504, 'Share image timed out');
    }
    if (error instanceof ShareAssetError && error.kind === 'too-large') {
      return errorResponse(413, 'Share asset is too large');
    }
    return errorResponse(502, 'Share image is unavailable');
  }
}

async function handleCompare(request: Request, env: WorkerEnv): Promise<Response> {
  if (request.method !== 'GET') return env.ASSETS.fetch(request);
  const selection = parseSelection(new URL(request.url).searchParams);
  if (!selection.ok) return env.ASSETS.fetch(request);

  let products;
  try {
    products = await loadProducts(env, request.url, selection.slugs, createAssetBudget());
  } catch {
    return env.ASSETS.fetch(request);
  }

  const response = await env.ASSETS.fetch(request);
  if (!response.ok || !(response.headers.get('content-type') ?? '').includes('text/html')) {
    return response;
  }

  const origin = new URL(request.url).origin;
  const imageUrl = `${origin}${SHARE_PATH}?${selectionQuery(selection.slugs)}`;
  const title = `Compare ${products.map((product) => `${product.brand} ${product.model}`).join(' vs ')}`;
  const canonical = `${origin}${COMPARE_PATH}`;
  const metadata = [
    `<link rel="canonical" href="${htmlEscape(canonical)}">`,
    `<meta property="og:title" content="${htmlEscape(title)}">`,
    `<meta property="og:image" content="${htmlEscape(imageUrl)}">`,
  ].join('');
  return new HTMLRewriter()
    .on('head', {
      element(element) {
        element.append(metadata, { html: true });
      },
    })
    .transform(response);
}

export default {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const pathname = new URL(request.url).pathname;
    if (pathname === SHARE_PATH) return handleShare(request, env);
    if (pathname === COMPARE_PATH) return handleCompare(request, env);
    return env.ASSETS.fetch(request);
  },
};
