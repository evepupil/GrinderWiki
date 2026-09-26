export type StructuredDataObject = Record<string, unknown>;

export interface BreadcrumbItem {
  readonly name: string;
  readonly url: string;
}

export function normalizeOrigin(origin: string | null): URL | null {
  if (origin === null) return null;

  const parsed = new URL(origin);
  if (
    (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') ||
    parsed.username.length > 0 ||
    parsed.password.length > 0
  ) {
    throw new Error('Site origin must be an HTTP or HTTPS URL without credentials');
  }
  return new URL(parsed.origin);
}

export function urlForRoute(route: string, origin: URL | null): string {
  return origin === null ? route : new URL(route, origin).href;
}

export function xmlEscape(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

export function safeText(value: string): string {
  return Array.from(value, (character) => {
    const codePoint = character.codePointAt(0) ?? 0;
    return codePoint < 32 || codePoint === 127 ? ' ' : character;
  })
    .join('')
    .replace(/\s+/g, ' ')
    .trim();
}

export function publicPathToUrl(value: string, origin: URL | null): string | null {
  if (!value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return null;
  try {
    const url = new URL(value, 'https://local.invalid');
    if (url.origin !== 'https://local.invalid') return null;
    const localPath = `${url.pathname}${url.search}${url.hash}`;
    return origin === null ? localPath : new URL(localPath, origin).href;
  } catch {
    return null;
  }
}
