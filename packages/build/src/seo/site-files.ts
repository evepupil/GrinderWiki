import { lstat, readdir, realpath, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { CategoryDefinition, PublicProduct, SiteConfig } from '@wiki-forge/catalog';
import { normalizeOrigin, safeText, urlForRoute, xmlEscape } from './shared.js';

const SITEMAP_URL_LIMIT = 50_000;
const SITEMAP_BYTE_LIMIT = 50 * 1024 * 1024;
const URLSET_PREFIX =
  '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n';
const URLSET_SUFFIX = '</urlset>\n';
const SITEMAP_INDEX_PREFIX =
  '<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n';
const SITEMAP_INDEX_SUFFIX = '</sitemapindex>\n';

export async function generateSiteFiles(options: {
  readonly site: SiteConfig;
  readonly category: CategoryDefinition;
  readonly products: readonly PublicProduct[];
  readonly outputDirectory: string;
}): Promise<void> {
  const root = path.resolve(options.outputDirectory);
  const rootInfo = await lstat(root);
  if (rootInfo.isSymbolicLink() || !rootInfo.isDirectory()) {
    throw new Error('Built site output must be a regular directory');
  }
  const rootRealPath = await realpath(root);
  const origin = normalizeOrigin(options.site.origin);
  const routes = (await listIndexRoutes(rootRealPath)).sort((left, right) =>
    left.localeCompare(right),
  );
  const sitemapFiles = buildSitemapFiles(routes, origin);
  const robots = ['User-agent: *', 'Allow: /'];
  if (origin !== null) robots.push(`Sitemap: ${new URL('/sitemap.xml', origin).href}`);

  const files: Record<string, string> = {
    ...sitemapFiles,
    'robots.txt': `${robots.join('\n')}\n`,
    'llms.txt': await buildLlmsFile(
      options.site,
      options.category,
      options.products,
      routes,
      rootRealPath,
      origin,
    ),
  };
  if (options.site.adsEnabled) files['ads.txt'] = `${validateAdvertising(options.site)}\n`;

  for (const [name, content] of Object.entries(files)) {
    await writeGeneratedFile(rootRealPath, name, content);
  }
  await removeStaleSitemapParts(rootRealPath, new Set(Object.keys(sitemapFiles)));
}

async function listIndexRoutes(root: string): Promise<string[]> {
  const routes: string[] = [];
  async function visit(directory: string, relativeDirectory: string): Promise<void> {
    const entries = await readdir(directory, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue;
      const entryPath = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        await visit(entryPath, path.posix.join(relativeDirectory, entry.name));
      } else if (entry.isFile() && entry.name === 'index.html') {
        const route = relativeDirectory.length === 0 ? '/' : `/${encodeRoute(relativeDirectory)}/`;
        routes.push(route);
      }
    }
  }
  await visit(root, '');
  return routes;
}

function encodeRoute(relativeDirectory: string): string {
  return relativeDirectory
    .split('/')
    .map((segment) =>
      encodeURIComponent(segment).replace(
        /[!'()*]/g,
        (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
      ),
    )
    .join('/');
}

function buildSitemapFiles(routes: readonly string[], origin: URL | null): Record<string, string> {
  if (origin === null) {
    return { 'sitemap.xml': `${URLSET_PREFIX}${URLSET_SUFFIX}` };
  }

  const entries = routes.map((route) => {
    const location = xmlEscape(urlForRoute(route, origin));
    return `  <url><loc>${location}</loc></url>\n`;
  });
  const chunks: string[][] = [];
  let current: string[] = [];
  let currentBytes = Buffer.byteLength(URLSET_PREFIX + URLSET_SUFFIX);

  for (const entry of entries) {
    const entryBytes = Buffer.byteLength(entry);
    if (Buffer.byteLength(URLSET_PREFIX + URLSET_SUFFIX) + entryBytes > SITEMAP_BYTE_LIMIT) {
      throw new Error('A sitemap URL exceeds the sitemap file size limit');
    }
    if (current.length >= SITEMAP_URL_LIMIT || currentBytes + entryBytes > SITEMAP_BYTE_LIMIT) {
      chunks.push(current);
      current = [];
      currentBytes = Buffer.byteLength(URLSET_PREFIX + URLSET_SUFFIX);
    }
    current.push(entry);
    currentBytes += entryBytes;
  }
  if (current.length > 0 || chunks.length === 0) chunks.push(current);

  if (chunks.length === 1) {
    return { 'sitemap.xml': `${URLSET_PREFIX}${chunks[0]?.join('') ?? ''}${URLSET_SUFFIX}` };
  }
  if (chunks.length > SITEMAP_URL_LIMIT) {
    throw new Error('Sitemap index exceeds the sitemap URL count limit');
  }

  const files: Record<string, string> = {};
  const indexEntries: string[] = [];
  chunks.forEach((chunk, index) => {
    const name = `sitemap-${String(index + 1)}.xml`;
    files[name] = `${URLSET_PREFIX}${chunk.join('')}${URLSET_SUFFIX}`;
    indexEntries.push(
      `  <sitemap><loc>${xmlEscape(new URL(`/${name}`, origin).href)}</loc></sitemap>\n`,
    );
  });
  const index = `${SITEMAP_INDEX_PREFIX}${indexEntries.join('')}${SITEMAP_INDEX_SUFFIX}`;
  if (Buffer.byteLength(index) > SITEMAP_BYTE_LIMIT) {
    throw new Error('Sitemap index exceeds the sitemap file size limit');
  }
  files['sitemap.xml'] = index;
  return files;
}

async function buildLlmsFile(
  site: SiteConfig,
  category: CategoryDefinition,
  products: readonly PublicProduct[],
  routes: readonly string[],
  root: string,
  origin: URL | null,
): Promise<string> {
  const routeSet = new Set(routes);
  const productByRoute = new Map<string, PublicProduct>();
  for (const product of products) {
    if (!isSafeSlug(product.slug)) continue;
    const route = `/products/${encodeURIComponent(product.slug)}/`;
    if (routeSet.has(route)) productByRoute.set(route, product);
  }

  const lines = [
    `# ${safeText(site.name)}`,
    '',
    `> Public ${safeText(category.name)} reference with searchable catalog pages and sourced product specifications.`,
    '',
    '## Pages',
  ];
  for (const route of routes) {
    const product = productByRoute.get(route);
    const label = product === undefined ? routeLabel(route) : `${product.brand} ${product.model}`;
    lines.push(`- [${markdownText(safeText(label))}](${markdownUrl(urlForRoute(route, origin))})`);
  }

  const productDataLinks: string[] = [];
  for (const [route, product] of productByRoute) {
    const dataPath = path.join(root, 'data', 'products', `${product.slug}.json`);
    if (!(await isRegularFileInside(root, dataPath))) continue;
    const publicPath = `/data/products/${encodeURIComponent(product.slug)}.json`;
    productDataLinks.push(
      `- [${markdownText(safeText(`${product.brand} ${product.model}`))}](${markdownUrl(urlForRoute(publicPath, origin))}) (${markdownUrl(urlForRoute(route, origin))})`,
    );
  }
  if (productDataLinks.length > 0) {
    lines.push('', '## Product data', ...productDataLinks);
  }
  return `${lines.join('\n')}\n`;
}

function validateAdvertising(site: SiteConfig): string {
  const advertising = site.advertising;
  if (advertising === undefined) {
    throw new Error('Advertising is enabled but configuration is missing');
  }
  const publisherId = advertising.publisherId.trim();
  const slotId = advertising.slotId.trim();
  if (!isAuthorizationToken(publisherId) || !isAuthorizationToken(slotId)) {
    throw new Error('Advertising publisherId and slotId must be configured values');
  }
  if (advertising.adsTxt.length === 0) {
    throw new Error('Advertising requires at least one ads.txt authorization');
  }

  const lines = advertising.adsTxt.map((entry) => {
    const line = entry.trim();
    if (line.length === 0 || /[\r\n]/.test(line)) {
      throw new Error('ads.txt entries must be non-empty single lines');
    }
    const fields = line.split(',').map((field) => field.trim());
    const [system, sellerId, relationship, authorityId] = fields;
    if (
      (fields.length !== 3 && fields.length !== 4) ||
      fields.some((field) => field.length === 0) ||
      system === undefined ||
      sellerId === undefined ||
      relationship === undefined ||
      !isAdsSystem(system) ||
      !isAuthorizationToken(sellerId) ||
      !/^(DIRECT|RESELLER)$/i.test(relationship) ||
      (authorityId !== undefined && !/^[a-z0-9_-]+$/i.test(authorityId))
    ) {
      throw new Error(`Invalid ads.txt authorization: ${line}`);
    }
    return fields.join(', ');
  });
  if (!advertising.adsTxt.some((entry) => entry.split(',')[1]?.trim() === publisherId)) {
    throw new Error('ads.txt authorizations must include the configured publisherId');
  }
  return lines.join('\n');
}

function isAuthorizationToken(value: string): boolean {
  return (
    /^[a-z0-9][a-z0-9_-]{0,127}$/i.test(value) &&
    !/(?:placeholder|example|changeme|your[-_ ]|todo)/i.test(value)
  );
}

function isAdsSystem(value: string): boolean {
  return /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i.test(value);
}

function isSafeSlug(slug: string): boolean {
  return /^[a-z0-9][a-z0-9-]{0,95}$/.test(slug);
}

async function isRegularFileInside(root: string, target: string): Promise<boolean> {
  try {
    const info = await lstat(target);
    if (info.isSymbolicLink() || !info.isFile()) return false;
    const targetRealPath = await realpath(target);
    const relative = path.relative(root, targetRealPath);
    return relative.length > 0 && !relative.startsWith('..') && !path.isAbsolute(relative);
  } catch (error) {
    if (isMissing(error)) return false;
    throw error;
  }
}

async function writeGeneratedFile(root: string, name: string, content: string): Promise<void> {
  const target = path.join(root, name);
  try {
    const info = await lstat(target);
    if (info.isSymbolicLink() || !info.isFile()) {
      throw new Error(`Generated site file path is not a regular file: ${name}`);
    }
  } catch (error) {
    if (!isMissing(error)) throw error;
  }
  await writeFile(target, content, 'utf8');
}

async function removeStaleSitemapParts(
  root: string,
  currentNames: ReadonlySet<string>,
): Promise<void> {
  for (const entry of await readdir(root, { withFileTypes: true })) {
    if (!/^sitemap-\d+\.xml$/.test(entry.name) || currentNames.has(entry.name)) continue;
    const target = path.join(root, entry.name);
    const info = await lstat(target);
    if (info.isFile() && !info.isSymbolicLink()) await unlink(target);
  }
}

function routeLabel(route: string): string {
  if (route === '/') return 'Home';
  return route
    .split('/')
    .filter(Boolean)
    .map((segment) => {
      try {
        return decodeURIComponent(segment).replaceAll('-', ' ');
      } catch {
        return segment.replaceAll('-', ' ');
      }
    })
    .join(' / ');
}

function markdownText(value: string): string {
  return value
    .replace(/[\\`*_{}<>]/g, '\\$&')
    .replaceAll('[', '\\[')
    .replaceAll(']', '\\]');
}

function markdownUrl(value: string): string {
  return value.replace(/[()\\\s]/g, (character) => encodeURIComponent(character));
}

function isMissing(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT';
}
