import { readFileSync } from 'node:fs';
import path from 'node:path';
import { parseProduct } from '@wiki-forge/catalog';
import type { ProductInput } from '@wiki-forge/catalog';
import { openCatalog } from '@wiki-forge/storage';
import type { SiteContext } from '../site-config.js';
import { errorMessage } from '../site-config.js';

export interface IngestOptions {
  readonly site: SiteContext;
  readonly filePath: string;
}

export interface IngestReport {
  readonly saved: readonly string[];
  readonly failed: readonly { readonly slug: string; readonly reason: string }[];
}

/**
 * Read the ingest file, validate every product before touching the database,
 * then save each product in its own transaction.
 */
export async function runIngest(options: IngestOptions): Promise<IngestReport> {
  const absoluteInput = path.resolve(options.filePath);
  const raw = readJsonFile(absoluteInput);
  const entries = Array.isArray(raw) ? raw : [raw];
  if (entries.length === 0) {
    throw new Error(`Ingest file contains no products: ${absoluteInput}`);
  }

  // Validate the whole input first so a malformed file never writes anything.
  const products: ProductInput[] = entries.map((entry, index) =>
    parseEntry(entry, index, options.site),
  );

  const imageBaseDirectory = path.dirname(absoluteInput);

  const store = openCatalog(options.site.databasePath, options.site.siteId);
  const saved: string[] = [];
  const failed: { slug: string; reason: string }[] = [];
  try {
    for (const product of products) {
      try {
        await store.saveProduct(product, options.site.category, imageBaseDirectory);
        saved.push(product.slug);
      } catch (error) {
        failed.push({ slug: product.slug, reason: errorMessage(error) });
      }
    }
  } finally {
    store.close();
  }

  return { saved, failed };
}

function parseEntry(entry: unknown, index: number, site: SiteContext): ProductInput {
  try {
    return parseProduct(entry, site.category);
  } catch (error) {
    throw new Error(`Invalid product at index ${String(index)}: ${errorMessage(error)}`, {
      cause: error,
    });
  }
}

function readJsonFile(filePath: string): unknown {
  let text: string;
  try {
    text = readFileSync(filePath, 'utf8');
  } catch (error) {
    if (isMissingFile(error)) {
      throw new Error(`Ingest file does not exist: ${filePath}`, { cause: error });
    }
    throw error;
  }
  try {
    return JSON.parse(text) as unknown;
  } catch (error) {
    throw new Error(`Ingest file is not valid JSON: ${filePath}`, { cause: error });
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

export function formatIngestReport(report: IngestReport, filePath: string): string {
  const lines: string[] = [`Ingest source: ${path.resolve(filePath)}`];
  lines.push(`Saved ${String(report.saved.length)} product(s):`);
  for (const slug of report.saved) lines.push(`  ok   ${slug}`);
  if (report.failed.length > 0) {
    lines.push(`Failed ${String(report.failed.length)} product(s):`);
    for (const failure of report.failed) lines.push(`  fail ${failure.slug}: ${failure.reason}`);
  }
  return lines.join('\n');
}
