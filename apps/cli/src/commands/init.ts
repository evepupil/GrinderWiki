import {
  closeSync,
  lstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  realpathSync,
  rmdirSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { parseCategory, parseSite } from '@wiki-forge/catalog';
import { openCatalog } from '@wiki-forge/storage';

interface InitOptions {
  readonly projectRoot: string;
  readonly siteId: string;
  readonly name: string;
  readonly categoryPath: string;
}

function assertOptions(options: unknown): asserts options is InitOptions {
  if (typeof options !== 'object' || options === null || Array.isArray(options)) {
    throw new Error('Init options must be an object');
  }
  const expected = ['projectRoot', 'siteId', 'name', 'categoryPath'];
  const keys = Reflect.ownKeys(options);
  if (
    keys.length !== expected.length ||
    keys.some((key) => typeof key !== 'string' || !expected.includes(key)) ||
    expected.some((key) => !Object.hasOwn(options, key))
  ) {
    throw new Error('Init options must contain only projectRoot, siteId, name, and categoryPath');
  }

  for (const key of expected) {
    const value: unknown = Reflect.get(options, key);
    if (typeof value !== 'string' || value.trim().length === 0) {
      throw new Error(`Init option ${key} must be a non-empty string`);
    }
  }
  const siteId: unknown = Reflect.get(options, 'siteId');
  if (typeof siteId !== 'string' || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(siteId)) {
    throw new Error('Invalid site id: use lowercase letters, digits, and hyphens only');
  }
}

function isMissingPath(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT';
}

function pathExists(filePath: string): boolean {
  try {
    lstatSync(filePath);
    return true;
  } catch (error) {
    if (isMissingPath(error)) return false;
    throw error;
  }
}

function readCategory(categoryPath: string): unknown {
  let categoryInput: unknown;
  try {
    categoryInput = JSON.parse(readFileSync(categoryPath, 'utf8'));
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Could not read category JSON ${categoryPath}: ${message}`, { cause: error });
  }

  try {
    parseCategory(categoryInput);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Invalid category definition ${categoryPath}: ${message}`, { cause: error });
  }
  return categoryInput;
}

function createJsonFile(filePath: string, value: unknown, createdFiles: Set<string>): void {
  const descriptor = openSync(filePath, 'wx', 0o600);
  createdFiles.add(filePath);
  try {
    writeFileSync(descriptor, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  } finally {
    closeSync(descriptor);
  }
}

function removeCreatedContent(
  createdFiles: Set<string>,
  siteDirectory: string,
  siteDirectoryCreated: boolean,
  sitesDirectory: string,
  sitesDirectoryCreated: boolean,
): void {
  for (const filePath of [...createdFiles].reverse()) {
    try {
      unlinkSync(filePath);
    } catch {
      // Preserve the original failure and never remove files we did not create.
    }
  }
  if (siteDirectoryCreated) {
    try {
      rmdirSync(siteDirectory);
    } catch {
      // Leave unexpected concurrent content untouched.
    }
  }
  if (sitesDirectoryCreated) {
    try {
      rmdirSync(sitesDirectory);
    } catch {
      // Leave unexpected concurrent content untouched.
    }
  }
}

function initializeSite(options: unknown): { siteDirectory: string } {
  assertOptions(options);

  const projectRoot = realpathSync(path.resolve(options.projectRoot));
  const rootInfo = lstatSync(projectRoot);
  if (!rootInfo.isDirectory()) throw new Error(`Project root is not a directory: ${projectRoot}`);

  const site = parseSite({
    id: options.siteId,
    name: options.name,
    locale: 'en-US',
    origin: null,
    contactEmail: null,
    accentColor: '#2454b8',
    adsEnabled: false,
  });
  const categoryPath = path.isAbsolute(options.categoryPath)
    ? options.categoryPath
    : path.resolve(projectRoot, options.categoryPath);
  const category = readCategory(categoryPath);

  const sitesDirectory = path.join(projectRoot, 'sites');
  const siteDirectory = path.join(sitesDirectory, site.id);
  const sitesDirectoryExists = pathExists(sitesDirectory);
  if (sitesDirectoryExists) {
    const sitesInfo = lstatSync(sitesDirectory);
    if (!sitesInfo.isDirectory() || sitesInfo.isSymbolicLink()) {
      throw new Error(`Sites path must be a real directory: ${sitesDirectory}`);
    }
    if (pathExists(siteDirectory)) throw new Error(`Site already exists: ${siteDirectory}`);
  }

  const createdFiles = new Set<string>();
  let sitesDirectoryCreated = false;
  let siteDirectoryCreated = false;
  try {
    if (!sitesDirectoryExists) {
      mkdirSync(sitesDirectory);
      sitesDirectoryCreated = true;
    }
    mkdirSync(siteDirectory);
    siteDirectoryCreated = true;

    createJsonFile(path.join(siteDirectory, 'site.json'), site, createdFiles);
    createJsonFile(path.join(siteDirectory, 'category.json'), category, createdFiles);

    const databasePath = path.join(siteDirectory, 'catalog.sqlite');
    const store = openCatalog(databasePath, site.id);
    createdFiles.add(databasePath);
    store.close();

    return { siteDirectory };
  } catch (error) {
    removeCreatedContent(
      createdFiles,
      siteDirectory,
      siteDirectoryCreated,
      sitesDirectory,
      sitesDirectoryCreated,
    );
    throw error;
  }
}

export function runInit(options: {
  projectRoot: string;
  siteId: string;
  name: string;
  categoryPath: string;
}): Promise<{ siteDirectory: string }> {
  return Promise.resolve().then(() => initializeSite(options));
}
