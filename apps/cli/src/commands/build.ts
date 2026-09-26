import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { prepareSite } from '@wiki-forge/build';
import { openPreparedSite } from '@wiki-forge/build/reader';
import { generateSiteFiles } from '@wiki-forge/build/seo';
import { generateProductShareImages } from '@wiki-forge/build/share';
import type { CategoryDefinition, SiteConfig, StoredProduct } from '@wiki-forge/catalog';
import { openCatalog } from '@wiki-forge/storage';
import { runAstroSiteBuild } from '../pnpm.js';
import type { SiteContext } from '../site-config.js';

export interface BuildOptions {
  readonly site: SiteContext;
}

export interface BuildReport {
  readonly productCount: number;
  readonly preparedDirectory: string;
  readonly outputDirectory: string;
  readonly htmlFiles: number;
}

export async function runBuild(options: BuildOptions): Promise<BuildReport> {
  const { site } = options;

  // Read one consistent snapshot of the primary database, then release it.
  const store = openCatalog(site.databasePath, site.siteId, { readonly: true });
  let products;
  try {
    products = store.readProducts();
  } finally {
    store.close();
  }

  return buildPreparedSite({
    projectRoot: site.projectRoot,
    site: site.site,
    category: site.category,
    products,
    preparedDirectory: site.preparedDirectory,
    outputDirectory: site.outputDirectory,
  });
}

export interface PreparedBuildOptions {
  readonly projectRoot: string;
  readonly site: SiteConfig;
  readonly category: CategoryDefinition;
  readonly products: readonly StoredProduct[];
  readonly preparedDirectory: string;
  readonly outputDirectory: string;
}

/**
 * Shared build pipeline: prepare public artifacts, run the Astro build with the
 * prepared directory passed through the environment, then verify local links.
 */
export async function buildPreparedSite(options: PreparedBuildOptions): Promise<BuildReport> {
  const manifest = await prepareSite({
    site: options.site,
    category: options.category,
    products: options.products,
    outputDirectory: options.preparedDirectory,
  });

  await runAstroSiteBuild({
    projectRoot: options.projectRoot,
    preparedRoot: options.preparedDirectory,
    outputDirectory: options.outputDirectory,
  });

  if (!existsSync(options.outputDirectory)) {
    throw new Error(
      `Site build did not produce an output directory: ${options.outputDirectory}. ` +
        'The site package must honor SITE_PREPARED_ROOT and SITE_OUTPUT.',
    );
  }

  const prepared = openPreparedSite(options.preparedDirectory);
  try {
    const publicOptions = {
      site: options.site,
      category: options.category,
      products: prepared.listProducts(),
      outputDirectory: options.outputDirectory,
    };
    await generateProductShareImages(publicOptions);
    await generateSiteFiles(publicOptions);
  } finally {
    prepared.close();
  }
  const htmlFiles = verifyStaticLinks(options.outputDirectory);

  return {
    productCount: manifest.productCount,
    preparedDirectory: options.preparedDirectory,
    outputDirectory: options.outputDirectory,
    htmlFiles,
  };
}

const SKIPPED_SCHEMES = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i;

interface LinkIssue {
  readonly htmlFile: string;
  readonly reference: string;
}

/**
 * Verify that every local href/src in the generated HTML points at a real file.
 * External URLs, fragments and protocol-relative references are out of scope.
 */
export function verifyStaticLinks(outputDirectory: string): number {
  const root = path.resolve(outputDirectory);
  const htmlFiles = listHtmlFiles(root);
  if (htmlFiles.length === 0) {
    throw new Error(`Site build produced no HTML files in ${root}`);
  }

  const issues: LinkIssue[] = [];
  for (const htmlFile of htmlFiles) {
    const html = readFileSync(htmlFile, 'utf8');
    for (const reference of extractReferences(html)) {
      if (!isLocalReference(reference)) continue;
      const target = resolveReference(root, htmlFile, reference);
      if (target === null) {
        issues.push({ htmlFile, reference });
        continue;
      }
      if (!isExistingTarget(root, target)) {
        issues.push({ htmlFile, reference });
      }
    }
  }

  if (issues.length > 0) {
    const details = issues
      .slice(0, 20)
      .map((issue) => `  ${path.relative(root, issue.htmlFile)} -> ${issue.reference}`)
      .join('\n');
    const extra = issues.length > 20 ? `\n  ...and ${String(issues.length - 20)} more` : '';
    throw new Error(`Broken local links found in ${root}:\n${details}${extra}`);
  }

  return htmlFiles.length;
}

function extractReferences(html: string): string[] {
  const references: string[] = [];
  const attribute = /\b(?:href|src)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>`]+))/gi;
  for (const match of html.matchAll(attribute)) {
    const value = match[1] ?? match[2] ?? match[3];
    if (value !== undefined && value.length > 0) references.push(value);
  }
  return references;
}

function isLocalReference(reference: string): boolean {
  const trimmed = reference.trim();
  if (trimmed.length === 0) return false;
  if (trimmed.startsWith('#')) return false;
  if (SKIPPED_SCHEMES.test(trimmed)) return false;
  return true;
}

function stripQueryAndFragment(reference: string): string {
  const withoutFragment = reference.split('#')[0] ?? '';
  return withoutFragment.split('?')[0] ?? '';
}

/** Resolve a local reference to an absolute path, or null when it escapes the output root. */
function resolveReference(root: string, htmlFile: string, reference: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(stripQueryAndFragment(reference.trim()));
  } catch {
    return null;
  }
  if (decoded.length === 0) return null;

  const normalized = decoded.replaceAll('\\', '/');
  const target = normalized.startsWith('/')
    ? path.resolve(root, `.${normalized}`)
    : path.resolve(path.dirname(htmlFile), normalized);

  const relative = path.relative(root, target);
  if (relative.startsWith('..') || path.isAbsolute(relative)) return null;
  return target;
}

function isExistingTarget(root: string, target: string): boolean {
  if (existsSync(target)) {
    const info = statSync(target);
    if (info.isFile()) return true;
    if (info.isDirectory()) return existsSync(path.join(target, 'index.html'));
  }
  // Astro writes pretty URLs as directory indexes; also accept an explicit .html file.
  if (path.extname(target).length === 0 && existsSync(`${target}.html`)) return true;
  return false;
}

function listHtmlFiles(directory: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...listHtmlFiles(entryPath));
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.html')) {
      files.push(entryPath);
    }
  }
  return files;
}
