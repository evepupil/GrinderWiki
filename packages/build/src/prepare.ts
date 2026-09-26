import { createHash, randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import {
  copyFile,
  lstat,
  mkdir,
  mkdtemp,
  readdir,
  rename,
  rm,
  rmdir,
  unlink,
  writeFile,
} from 'node:fs/promises';
import path from 'node:path';
import Database from 'better-sqlite3';
import { parseCategory, parseSite } from '@wiki-forge/catalog';
import type {
  CategoryDefinition,
  DerivedCatalog,
  PreparedSiteManifest,
  PublicProduct,
  SiteConfig,
  StoredProduct,
} from '@wiki-forge/catalog';
import { generateImages } from './images.js';
import { projectParameterValue, projectProduct } from './projection.js';
import { checkPublishableProducts } from './publish-check.js';
import { openPreparedSite } from './reader.js';
import { createSearchIndexTables, insertSearchIndexes } from './search-index.js';
import { enrichProducts, writeContentTables } from './content/index.js';
import { publicDatabaseUrl } from './database-url.js';

interface PreparedProduct {
  readonly source: StoredProduct;
  readonly document: PublicProduct;
}

interface ExistingOutput {
  readonly generatedAt: string;
  readonly databaseUrl: string;
  readonly ownedFiles: readonly string[];
}

interface RollbackEntry {
  readonly target: string;
  readonly backup: string | null;
  readonly existed: boolean;
}

export async function prepareSite(options: {
  site: SiteConfig;
  category: CategoryDefinition;
  products: readonly StoredProduct[];
  outputDirectory: string;
}): Promise<PreparedSiteManifest> {
  const site = parseSite(options.site);
  const category = parseCategory(options.category);
  const checked = checkPublishableProducts(options.products, category);
  if (checked.products.length === 0) {
    throw new Error('No publishable products; refusing to prepare an empty site');
  }

  const outputDirectory = path.resolve(options.outputDirectory);
  const parentDirectory = path.dirname(outputDirectory);
  await mkdir(parentDirectory, { recursive: true });
  const initialOutput = await inspectExistingOutput(outputDirectory);
  const prefix = path.basename(outputDirectory) || 'prepared-site';
  const stagingDirectory = await mkdtemp(path.join(parentDirectory, `.${prefix}.tmp-`));

  try {
    const publicDirectory = path.join(stagingDirectory, 'public');
    const dataDirectory = path.join(publicDirectory, 'data');
    const productsDirectory = path.join(dataDirectory, 'products');
    const mediaDirectory = path.join(publicDirectory, 'media');
    await Promise.all([
      mkdir(productsDirectory, { recursive: true }),
      mkdir(mediaDirectory, { recursive: true }),
    ]);

    const emittedDigests = new Set<string>();
    const preparedProducts: PreparedProduct[] = [];
    for (const product of checked.products) {
      const images = await generateImages(product.images, mediaDirectory, emittedDigests);
      const document = projectProduct(product, images);
      preparedProducts.push({ source: product, document });
    }

    const enriched = enrichProducts(
      preparedProducts.map(({ document }) => document),
      category,
    );
    const enrichedBySlug = new Map(enriched.products.map((product) => [product.slug, product]));
    const completeProducts = preparedProducts.map(({ source }) => {
      const document = enrichedBySlug.get(source.slug);
      if (!document) throw new Error(`Missing generated content for ${source.slug}`);
      return { source, document };
    });
    for (const { document } of completeProducts) {
      await writeFile(
        path.join(productsDirectory, `${document.slug}.json`),
        `${JSON.stringify(document, null, 2)}\n`,
        { flag: 'wx' },
      );
    }

    const temporaryDatabasePath = path.join(dataDirectory, 'catalog-building.sqlite');
    buildDatabase(temporaryDatabasePath, completeProducts, category, enriched.content);
    const databaseDigest = await hashFile(temporaryDatabasePath);
    const databaseFilename = `catalog-${databaseDigest}.sqlite`;
    await rename(temporaryDatabasePath, path.join(dataDirectory, databaseFilename));

    const brands = [...new Set(preparedProducts.map(({ source }) => source.brand))].sort(
      (left, right) => left.localeCompare(right, 'en-US'),
    );
    const manifest: PreparedSiteManifest = {
      schemaVersion: 1,
      site,
      category,
      databaseUrl: publicDatabaseUrl(site, databaseFilename),
      productCount: preparedProducts.length,
      brands,
      generatedAt: new Date().toISOString(),
      rejected: checked.rejected,
    };
    await writeFile(
      path.join(stagingDirectory, 'manifest.json'),
      `${JSON.stringify(manifest, null, 2)}\n`,
      { flag: 'wx' },
    );

    const publicFiles = await listFiles(publicDirectory, stagingDirectory);
    const files = [...publicFiles, 'manifest.json'];
    await commitStagedOutput(stagingDirectory, outputDirectory, files, initialOutput);
    return manifest;
  } finally {
    await rm(stagingDirectory, { recursive: true, force: true });
  }
}

function buildDatabase(
  databasePath: string,
  products: readonly PreparedProduct[],
  category: CategoryDefinition,
  content: DerivedCatalog,
): void {
  const database = new Database(databasePath);
  try {
    database.pragma('page_size = 4096');
    database.pragma('journal_mode = DELETE');
    database.pragma('synchronous = FULL');
    database.pragma('foreign_keys = ON');
    database.exec(`
      CREATE TABLE products (
        slug TEXT PRIMARY KEY NOT NULL,
        brand TEXT NOT NULL,
        model TEXT NOT NULL,
        availability TEXT NOT NULL,
        document TEXT NOT NULL
      );
      CREATE TABLE parameters (
        product_slug TEXT NOT NULL REFERENCES products(slug) ON DELETE CASCADE,
        key TEXT NOT NULL,
        number_value REAL,
        range_min REAL,
        range_max REAL,
        text_value TEXT,
        PRIMARY KEY (product_slug, key),
        CHECK (range_min IS NULL OR range_max IS NULL OR range_min <= range_max)
      );
      CREATE VIRTUAL TABLE products_fts USING fts5(
        slug UNINDEXED,
        brand,
        model,
        aliases
      );
      CREATE INDEX products_brand_availability_idx
        ON products(brand, availability);
      CREATE INDEX products_lookup_idx
        ON products(slug, availability, brand, model);
      CREATE INDEX products_availability_brand_idx
        ON products(availability, brand, slug, model);
      CREATE INDEX products_brand_lookup_idx
        ON products(brand, availability, slug, model);
      CREATE UNIQUE INDEX products_slug_unique_idx ON products(slug);
      CREATE INDEX parameters_sort_value_product_idx
        ON parameters(key, COALESCE(number_value, range_min), product_slug);
      CREATE INDEX parameters_bounds_idx
        ON parameters(key, COALESCE(range_max, number_value), COALESCE(range_min, number_value), product_slug);
      CREATE INDEX parameters_product_key_values_idx
        ON parameters(product_slug, key, number_value, range_min, range_max);
    `);
    createSearchIndexTables(database);

    const insertProduct = database.prepare(`
      INSERT INTO products (slug, brand, model, availability, document)
      VALUES (@slug, @brand, @model, @availability, @document)
    `);
    const insertParameter = database.prepare(`
      INSERT INTO parameters (
        product_slug, key, number_value, range_min, range_max, text_value
      ) VALUES (@productSlug, @key, @numberValue, @rangeMin, @rangeMax, @textValue)
    `);
    const insertFts = database.prepare(`
      INSERT INTO products_fts (slug, brand, model, aliases)
      VALUES (@slug, @brand, @model, @aliases)
    `);

    const insertAll = database.transaction(() => {
      for (const { source, document } of products) {
        insertProduct.run({
          slug: document.slug,
          brand: document.brand,
          model: document.model,
          availability: document.availability,
          document: JSON.stringify(document),
        });
        insertFts.run({
          slug: document.slug,
          brand: document.brand,
          model: document.model,
          aliases: document.aliases.join(' '),
        });
        for (const [key, fact] of Object.entries(source.facts)) {
          insertParameter.run({
            productSlug: document.slug,
            key,
            ...projectParameterValue(fact),
          });
        }
      }
    });
    insertAll();
    insertSearchIndexes(database, products, category);
    writeContentTables(database, content);
  } finally {
    if (database.open) {
      database.close();
    }
  }
}

async function inspectExistingOutput(directory: string): Promise<ExistingOutput | null> {
  try {
    const info = await lstat(directory);
    if (info.isSymbolicLink() || !info.isDirectory()) {
      throw new Error('Output path exists but is not a regular directory');
    }
  } catch (error) {
    if (isMissing(error)) {
      return null;
    }
    throw error;
  }

  const reader = openPreparedSite(directory);
  try {
    const products = reader.listProducts();
    if (products.length !== reader.manifest.productCount) {
      throw new Error('Prepared manifest product count does not match the public database');
    }
    const ownedFiles = new Set<string>([
      'manifest.json',
      path.join('public', 'data', path.basename(reader.manifest.databaseUrl)),
    ]);
    for (const product of products) {
      if (!/^[a-z0-9][a-z0-9-]{0,95}$/.test(product.slug)) {
        throw new Error('Prepared database contains an unsafe product slug');
      }
      ownedFiles.add(path.join('public', 'data', 'products', `${product.slug}.json`));
      for (const image of product.images) {
        for (const url of [image.url, image.thumbnailUrl]) {
          if (
            url.startsWith('/media/') &&
            /^[a-f0-9]{64}-(?:thumb|detail)\.webp$/.test(url.slice('/media/'.length))
          ) {
            ownedFiles.add(path.join('public', 'media', url.slice('/media/'.length)));
          }
        }
      }
    }
    return {
      generatedAt: reader.manifest.generatedAt,
      databaseUrl: reader.manifest.databaseUrl,
      ownedFiles: [...ownedFiles],
    };
  } finally {
    reader.close();
  }
}

async function commitStagedOutput(
  stagingDirectory: string,
  outputDirectory: string,
  files: readonly string[],
  initialOutput: ExistingOutput | null,
): Promise<void> {
  const currentOutput = await inspectExistingOutput(outputDirectory);
  const currentGeneratedAt = currentOutput?.generatedAt;
  const currentDatabaseUrl = currentOutput?.databaseUrl;
  const outputChanged =
    initialOutput === null
      ? currentOutput !== null
      : currentGeneratedAt !== initialOutput.generatedAt ||
        currentDatabaseUrl !== initialOutput.databaseUrl;
  if (outputChanged) {
    throw new Error('Output directory changed while the prepared site was being generated');
  }

  const createdDirectories: string[] = [];
  const rollbackDirectory = path.join(stagingDirectory, '.rollback');
  await mkdir(rollbackDirectory);
  const journal: RollbackEntry[] = [];
  const installedTemporaries: string[] = [];

  try {
    for (const relativeFile of files) {
      if (path.isAbsolute(relativeFile) || relativeFile.split(/[\\/]/).includes('..')) {
        throw new Error(`Unsafe staged output path: ${relativeFile}`);
      }
      const target = await ensureOutputParent(
        outputDirectory,
        path.dirname(relativeFile),
        createdDirectories,
      );
      const targetFile = path.join(target, path.basename(relativeFile));
      let existed = false;
      try {
        const info = await lstat(targetFile);
        if (info.isSymbolicLink() || !info.isFile()) {
          throw new Error(`Generated output target is not a regular file: ${targetFile}`);
        }
        existed = true;
      } catch (error) {
        if (!isMissing(error)) {
          throw error;
        }
      }

      let backup: string | null = null;
      if (existed) {
        backup = path.join(rollbackDirectory, randomUUID());
        await copyFile(targetFile, backup);
      }
      const temporary = `${targetFile}.install-${randomUUID()}`;
      installedTemporaries.push(temporary);
      await copyFile(path.join(stagingDirectory, relativeFile), temporary);
      journal.push({ target: targetFile, backup, existed });
      if (existed) {
        await unlink(targetFile);
      }
      await rename(temporary, targetFile);
      installedTemporaries.pop();
    }

    const stagedFiles = new Set(files);
    for (const relativeFile of initialOutput?.ownedFiles ?? []) {
      if (stagedFiles.has(relativeFile)) {
        continue;
      }
      if (path.isAbsolute(relativeFile) || relativeFile.split(/[\\/]/).includes('..')) {
        throw new Error(`Unsafe previous output path: ${relativeFile}`);
      }
      const target = await ensureOutputParent(
        outputDirectory,
        path.dirname(relativeFile),
        createdDirectories,
      );
      const targetFile = path.join(target, path.basename(relativeFile));
      const info = await lstatIfPresent(targetFile);
      if (!info) {
        continue;
      }
      if (info.isSymbolicLink() || !info.isFile()) {
        throw new Error(`Previous generated output is not a regular file: ${targetFile}`);
      }
      const backup = path.join(rollbackDirectory, randomUUID());
      await copyFile(targetFile, backup);
      journal.push({ target: targetFile, backup, existed: true });
      await unlink(targetFile);
    }
  } catch (error) {
    const rollbackErrors: unknown[] = [];
    for (const entry of journal.reverse()) {
      try {
        await removeIfPresent(entry.target);
        if (entry.existed && entry.backup) {
          await copyFile(entry.backup, entry.target);
        }
      } catch (rollbackError) {
        rollbackErrors.push(rollbackError);
      }
    }
    await Promise.all(installedTemporaries.map(async (temporary) => removeIfPresent(temporary)));
    for (const directory of createdDirectories.reverse()) {
      try {
        await rmdir(directory);
      } catch (removeError) {
        if (!isMissing(removeError) && !isNotEmpty(removeError)) {
          rollbackErrors.push(removeError);
        }
      }
    }
    if (rollbackErrors.length > 0) {
      throw new AggregateError([error, ...rollbackErrors], 'Output commit and rollback failed', {
        cause: error,
      });
    }
    throw error;
  }
}

async function ensureOutputParent(
  outputDirectory: string,
  relativeDirectory: string,
  createdDirectories: string[],
): Promise<string> {
  const outputInfo = await lstatIfPresent(outputDirectory);
  if (!outputInfo) {
    await mkdir(outputDirectory);
    createdDirectories.push(outputDirectory);
  } else if (outputInfo.isSymbolicLink() || !outputInfo.isDirectory()) {
    throw new Error('Output path must be a regular directory');
  }

  let current = outputDirectory;
  const parts = relativeDirectory === '.' ? [] : relativeDirectory.split(path.sep);
  for (const part of parts) {
    if (!part || part === '.' || part === '..') {
      throw new Error(`Unsafe output directory component: ${part}`);
    }
    current = path.join(current, part);
    const info = await lstatIfPresent(current);
    if (!info) {
      await mkdir(current);
      createdDirectories.push(current);
    } else if (info.isSymbolicLink() || !info.isDirectory()) {
      throw new Error(`Generated output directory is not a real directory: ${current}`);
    }
  }
  return current;
}

async function listFiles(directory: string, baseDirectory = directory): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const absolutePath = path.join(directory, entry.name);
    if (entry.isSymbolicLink()) {
      throw new Error(`Unexpected symbolic link in staging output: ${absolutePath}`);
    }
    if (entry.isDirectory()) {
      files.push(...(await listFiles(absolutePath, baseDirectory)));
    } else if (entry.isFile()) {
      files.push(path.relative(baseDirectory, absolutePath));
    } else {
      throw new Error(`Unexpected filesystem entry in staging output: ${absolutePath}`);
    }
  }
  return files.sort((left, right) => left.localeCompare(right, 'en-US'));
}

async function hashFile(filePath: string): Promise<string> {
  const hash = createHash('sha256');
  await new Promise<void>((resolve, reject) => {
    const stream = createReadStream(filePath);
    stream.on('data', (chunk: string | Buffer) => {
      hash.update(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
    });
    stream.on('error', reject);
    stream.on('end', resolve);
  });
  return hash.digest('hex');
}

async function lstatIfPresent(filePath: string) {
  try {
    return await lstat(filePath);
  } catch (error) {
    if (isMissing(error)) {
      return null;
    }
    throw error;
  }
}

async function removeIfPresent(filePath: string): Promise<void> {
  try {
    await unlink(filePath);
  } catch (error) {
    if (!isMissing(error)) {
      throw error;
    }
  }
}

function isMissing(error: unknown): boolean {
  return hasErrorCode(error, 'ENOENT');
}

function isNotEmpty(error: unknown): boolean {
  return hasErrorCode(error, 'ENOTEMPTY') || hasErrorCode(error, 'EEXIST');
}

function hasErrorCode(error: unknown, code: string): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === code;
}
