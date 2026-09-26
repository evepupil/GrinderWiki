import { access, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { openPreparedSite } from '@wiki-forge/build';
import type { PreparedSiteReader } from '@wiki-forge/build';
import type { PublicProduct } from '@wiki-forge/catalog';

export interface AcceptancePaths {
  readonly preparedDirectory: string;
  readonly siteDirectory: string;
  readonly outputDirectory: string;
}

export interface AcceptanceData {
  readonly paths: AcceptancePaths;
  readonly reader: PreparedSiteReader;
  readonly products: readonly PublicProduct[];
  readonly databaseFile: string;
  readonly productPageSlugs: readonly string[];
}

export function acceptancePaths(cwd = process.cwd()): AcceptancePaths {
  return {
    preparedDirectory: path.resolve(
      cwd,
      process.env['M1_PREPARED_DIR'] ?? 'artifacts/grinders/prepared',
    ),
    siteDirectory: path.resolve(cwd, process.env['M1_SITE_DIR'] ?? 'artifacts/grinders/site'),
    outputDirectory: path.resolve(
      cwd,
      process.env['M1_ACCEPTANCE_DIR'] ?? 'artifacts/grinders/acceptance',
    ),
  };
}

export async function loadAcceptanceData(paths: AcceptancePaths): Promise<AcceptanceData> {
  const siteInfo = await statIfExists(paths.siteDirectory);
  if (!siteInfo?.isDirectory()) {
    throw new Error(
      `BUILT_SITE_MISSING: static build directory does not exist: ${paths.siteDirectory}; build the site before acceptance.`,
    );
  }
  const preparedInfo = await statIfExists(path.join(paths.preparedDirectory, 'manifest.json'));
  if (!preparedInfo?.isFile()) {
    throw new Error(
      `PREPARED_MANIFEST_MISSING: prepared manifest does not exist: ${path.join(paths.preparedDirectory, 'manifest.json')}.`,
    );
  }

  const reader = openPreparedSite(paths.preparedDirectory);
  try {
    const databaseUrl = reader.manifest.databaseUrl;
    if (!/^\/data\/catalog-[a-f0-9]{64}\.sqlite$/.test(databaseUrl)) {
      throw new Error(`PUBLIC_DATABASE_URL_INVALID: ${databaseUrl}`);
    }
    const databaseFile = path.resolve(paths.siteDirectory, `.${databaseUrl}`);
    const databaseInfo = await statIfExists(databaseFile);
    if (!databaseInfo?.isFile()) {
      throw new Error(
        `BUILT_DATABASE_MISSING: expected the built public SQLite database at ${databaseFile}.`,
      );
    }

    const products = reader.listProducts();
    if (products.length !== reader.manifest.productCount) {
      throw new Error(
        `PREPARED_PRODUCT_COUNT_MISMATCH: manifest says ${String(reader.manifest.productCount)}, reader returned ${String(products.length)}.`,
      );
    }
    const productPageSlugs = await findProductPageSlugs(path.join(paths.siteDirectory, 'products'));
    return { paths, reader, products, databaseFile, productPageSlugs };
  } catch (error) {
    reader.close();
    throw error;
  }
}

async function statIfExists(filePath: string) {
  try {
    return await stat(filePath);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}

async function findProductPageSlugs(directory: string): Promise<string[]> {
  const directoryInfo = await statIfExists(directory);
  if (!directoryInfo?.isDirectory()) return [];
  const slugs = new Set<string>();
  async function visit(current: string): Promise<void> {
    const entries = await readdir(current, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isSymbolicLink()) continue;
      const entryPath = path.join(current, entry.name);
      if (entry.isDirectory()) {
        if (path.resolve(current) === path.resolve(directory) && entry.name !== '') {
          const indexPath = path.join(entryPath, 'index.html');
          try {
            if ((await stat(indexPath)).isFile()) slugs.add(entry.name);
          } catch {
            await visit(entryPath);
          }
        } else {
          await visit(entryPath);
        }
      }
    }
  }
  await visit(directory);
  return [...slugs].sort((a, b) => a.localeCompare(b, 'en-US'));
}

export async function fileExists(filePath: string): Promise<boolean> {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}
