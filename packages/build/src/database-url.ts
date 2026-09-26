import type { SiteConfig } from '@wiki-forge/catalog';

export function publicDatabaseUrl(site: SiteConfig, filename: string): string {
  if (!site.databaseBaseUrl) return `/data/${filename}`;
  const prefix = site.deployment?.objectPrefix ?? 'catalogs';
  return `${site.databaseBaseUrl.replace(/\/$/u, '')}/${prefix}/${site.id}/${filename}`;
}

export function databaseFilename(databaseUrl: string): string {
  if (/^\/data\/catalog-[a-f0-9]{64}\.sqlite$/u.test(databaseUrl)) {
    return databaseUrl.slice('/data/'.length);
  }
  const address = new URL(databaseUrl);
  if (
    !['https:', 'http:'].includes(address.protocol) ||
    address.username ||
    address.password ||
    address.search ||
    address.hash
  ) {
    throw new Error('Prepared database URL must be a plain HTTP address');
  }
  const filename = address.pathname.split('/').at(-1) ?? '';
  if (!/^catalog-[a-f0-9]{64}\.sqlite$/u.test(filename)) {
    throw new Error('Prepared database URL has no valid content digest');
  }
  return filename;
}
