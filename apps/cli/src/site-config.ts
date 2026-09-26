import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseCategory, parseSite } from '@wiki-forge/catalog';
import type { CategoryDefinition, SiteConfig } from '@wiki-forge/catalog';

/** Site ids are used as directory names and must never allow path traversal. */
const SITE_ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}$/;

export interface SiteContext {
  readonly projectRoot: string;
  readonly siteId: string;
  readonly siteDirectory: string;
  readonly site: SiteConfig;
  readonly category: CategoryDefinition;
  readonly databasePath: string;
  readonly backupsDirectory: string;
  readonly preparedDirectory: string;
  readonly outputDirectory: string;
}

/**
 * Locate the repository root from this module's own URL so commands do not
 * depend on the shell's current directory.
 */
export function findProjectRoot(): string {
  let directory = path.dirname(fileURLToPath(import.meta.url));
  for (;;) {
    if (existsSync(path.join(directory, 'pnpm-workspace.yaml'))) return directory;
    const parent = path.dirname(directory);
    if (parent === directory) throw new Error('Could not locate the wiki-forge project root');
    directory = parent;
  }
}

export function parseSiteId(raw: string | undefined): string {
  if (raw === undefined || raw.length === 0) {
    throw new Error('Missing required option --site');
  }
  if (!SITE_ID_PATTERN.test(raw)) {
    throw new Error(
      `Invalid site id "${raw}": use lowercase letters, digits and hyphens only (no path separators)`,
    );
  }
  return raw;
}

export function loadSiteDefinition(
  siteDirectory: string,
  expectedSiteId: string,
): { readonly site: SiteConfig; readonly category: CategoryDefinition } {
  const sitePath = path.join(siteDirectory, 'site.json');
  const categoryPath = path.join(siteDirectory, 'category.json');

  const site = parseChecked(
    () => parseSite(readJsonFile(sitePath)),
    `site configuration ${sitePath}`,
  );
  const category = parseChecked(
    () => parseCategory(readJsonFile(categoryPath)),
    `category definition ${categoryPath}`,
  );

  if (site.id !== expectedSiteId) {
    throw new Error(
      `Site configuration id "${site.id}" does not match requested site "${expectedSiteId}"`,
    );
  }
  return { site, category };
}

export function loadSiteContext(siteId: string, projectRoot = findProjectRoot()): SiteContext {
  const siteDirectory = path.join(projectRoot, 'sites', siteId);
  const { site, category } = loadSiteDefinition(siteDirectory, siteId);
  return {
    projectRoot,
    siteId,
    siteDirectory,
    site,
    category,
    databasePath: path.join(siteDirectory, 'catalog.sqlite'),
    backupsDirectory: path.join(projectRoot, 'backups', siteId),
    preparedDirectory: path.join(projectRoot, 'artifacts', siteId, 'prepared'),
    outputDirectory: path.join(projectRoot, 'artifacts', siteId, 'site'),
  };
}

function readJsonFile(filePath: string): unknown {
  let text: string;
  try {
    text = readFileSync(filePath, 'utf8');
  } catch (error) {
    if (isMissingFile(error)) {
      throw new Error(`Missing configuration file: ${filePath}`, { cause: error });
    }
    throw error;
  }
  try {
    return JSON.parse(text) as unknown;
  } catch (error) {
    throw new Error(`Configuration file is not valid JSON: ${filePath}`, { cause: error });
  }
}

function parseChecked<T>(parse: () => T, label: string): T {
  try {
    return parse();
  } catch (error) {
    throw new Error(`Invalid ${label}: ${errorMessage(error)}`, { cause: error });
  }
}

function isMissingFile(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { readonly code?: unknown }).code === 'ENOENT'
  );
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
