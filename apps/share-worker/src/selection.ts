import type { SelectionResult } from './types.js';

const PRODUCT_SLUG = /^[a-z0-9][a-z0-9-]{0,95}$/;
const PRODUCT_ASSET = /^\/data\/products\/[a-z0-9][a-z0-9-]{0,95}\.json$/;
const MEDIA_ASSET = /^\/media\/[a-f0-9]{64}-(?:thumb|detail)\.webp$/;
const SHARE_MEDIA_ASSET = /^\/media\/[a-f0-9]{64}-share\.png$/;

export function parseSelection(input: string | URLSearchParams): SelectionResult {
  const parameters =
    input instanceof URLSearchParams
      ? input
      : new URLSearchParams(input.startsWith('?') ? input.slice(1) : input);
  const values = parameters.getAll('product');

  if (values.length < 2 || values.length > 4) return { ok: false, reason: 'count' };
  if (!values.every((slug) => PRODUCT_SLUG.test(slug))) return { ok: false, reason: 'slug' };

  const slugs = [...new Set(values)];
  if (slugs.length < 2 || slugs.length > 4) return { ok: false, reason: 'count' };
  return { ok: true, slugs };
}

export function validateAssetPath(candidate: string): string | null {
  if (
    !candidate.startsWith('/') ||
    candidate.startsWith('//') ||
    candidate.includes('\\') ||
    candidate.includes('%') ||
    candidate.includes('?') ||
    candidate.includes('#')
  ) {
    return null;
  }

  let parsed: URL;
  try {
    parsed = new URL(candidate, 'https://assets.invalid');
  } catch {
    return null;
  }

  if (
    parsed.origin !== 'https://assets.invalid' ||
    parsed.pathname !== candidate ||
    parsed.search !== '' ||
    parsed.hash !== ''
  ) {
    return null;
  }

  return PRODUCT_ASSET.test(candidate) ||
    MEDIA_ASSET.test(candidate) ||
    SHARE_MEDIA_ASSET.test(candidate)
    ? candidate
    : null;
}
