import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openPreparedSite } from '@wiki-forge/build/reader';
import type { PreparedSiteReader } from '@wiki-forge/build/reader';
import { readPreparedContent } from '@wiki-forge/build/content';
import type { DerivedCatalog } from '@wiki-forge/catalog';

const projectRoot = fileURLToPath(new URL('../../../../', import.meta.url));
const configuredRootValue = process.env.SITE_PREPARED_ROOT?.trim();
const configuredRoot =
  configuredRootValue !== undefined && configuredRootValue.length > 0
    ? configuredRootValue
    : undefined;
const preparedRoot = path.resolve(projectRoot, configuredRoot ?? 'artifacts/grinders/prepared');

let preparedSite: PreparedSiteReader | undefined;
let siteContent: DerivedCatalog | undefined;

export function getPreparedSite(): PreparedSiteReader {
  preparedSite ??= openPreparedSite(preparedRoot);
  return preparedSite;
}

export function getSiteContent(): DerivedCatalog {
  siteContent ??= readPreparedContent(preparedRoot);
  return siteContent;
}
