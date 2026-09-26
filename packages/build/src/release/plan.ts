import { createHash } from 'node:crypto';
import { copyFile, lstat, mkdtemp, open, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { SiteConfig } from '@wiki-forge/catalog';
import { databaseFilename } from '../database-url.js';
import { hashWorkerInputs } from './worker-inputs.js';
import {
  assertDirectoryPath,
  assertRegularFile,
  discoverPublicAssets,
  ensureDirectoryPath,
  isWithin,
  scanFileForTokens,
  sha256File,
} from './files.js';
import type {
  CreateReleasePlanOptions,
  ReleaseAsset,
  ReleaseBlocker,
  ReleaseCoverage,
  ReleaseDatabaseSample,
  ReleasePlan,
  ReleaseSitemap,
  ReleaseWorkerEntry,
} from './types.js';

const DATABASE_URL_PATTERN = /^catalog-([a-f0-9]{64})\.sqlite$/;
const SITEMAP_LIMIT_BYTES = 50 * 1024 * 1024;
const SITEMAP_LIMIT_URLS = 50_000;

interface ParsedManifest {
  readonly siteId: string;
  readonly databaseUrl: string;
  readonly productNamePlural: string;
}

export async function createReleasePlan(options: CreateReleasePlanOptions): Promise<ReleasePlan> {
  const sourceDirectory = await assertDirectoryPath(
    options.outputDirectory,
    'Built site directory',
  );
  const preparedDirectory = await assertDirectoryPath(
    options.preparedDirectory,
    'Prepared site directory',
  );
  const releaseDirectory = path.resolve(options.releaseDirectory);
  if (
    isWithin(sourceDirectory, releaseDirectory) ||
    isWithin(releaseDirectory, sourceDirectory) ||
    isWithin(preparedDirectory, releaseDirectory) ||
    isWithin(releaseDirectory, preparedDirectory)
  ) {
    throw new Error('Release directory must be separate from built and prepared directories');
  }

  const site = snapshotSite(options.site);
  const siteConfigSha256 = hashJson(site);
  const blockers: ReleaseBlocker[] = [];
  addSiteBlockers(site, blockers);

  const manifestPath = path.join(preparedDirectory, 'manifest.json');
  const manifestInfo = await assertRegularFile(
    manifestPath,
    'Prepared manifest',
    preparedDirectory,
  );
  const manifestSha256 = await sha256File(manifestInfo.path);
  const manifest = parsePreparedManifest(JSON.parse(await readFile(manifestInfo.path, 'utf8')));
  if (manifest.siteId !== site.id)
    throw new Error('Prepared manifest site does not match the requested site');

  const databaseLocalPath = path.join(
    preparedDirectory,
    'public',
    'data',
    databaseFilename(manifest.databaseUrl),
  );
  const databaseInfo = await assertRegularFile(
    databaseLocalPath,
    'Prepared database',
    preparedDirectory,
  );
  const databaseSha256 = await sha256File(databaseInfo.path);
  const manifestDatabaseDigest = DATABASE_URL_PATTERN.exec(
    databaseFilename(manifest.databaseUrl),
  )?.[1];
  if (manifestDatabaseDigest !== databaseSha256) {
    blockers.push({
      code: 'PREPARED_DATABASE_DIGEST_MISMATCH',
      message: 'Prepared manifest database URL does not match the database file SHA-256.',
    });
  }
  const samples = await readDatabaseSamples(databaseInfo.path, databaseInfo.sizeBytes);
  if (samples.length !== 3) {
    blockers.push({
      code: 'DATABASE_TOO_SMALL',
      message: 'The database must contain at least three bytes for independent Range checks.',
    });
  }

  const objectPath = makeDatabaseObjectPath(site, databaseSha256);
  const databaseUrl = makeDatabaseUrl(site, objectPath, databaseSha256);
  if (objectPath === null) {
    blockers.push({
      code: 'DATABASE_OBJECT_PATH_UNCONFIGURED',
      message: 'A valid deployment objectPrefix is required to create a versioned R2 object path.',
    });
  }

  const discovered = await discoverPublicAssets(sourceDirectory);
  const files: ReleaseAsset[] = [];
  for (const file of discovered) {
    files.push({
      path: file.relativePath,
      sizeBytes: file.sizeBytes,
      sha256: await sha256File(file.absolutePath),
    });
  }

  let targetReferenceCount = 0;
  let preparedReferenceCount = 0;
  for (const file of discovered) {
    const counts = await scanFileForTokens(file.absolutePath, [databaseUrl, manifest.databaseUrl]);
    targetReferenceCount += counts.get(databaseUrl) ?? 0;
    preparedReferenceCount += counts.get(manifest.databaseUrl) ?? 0;
  }
  if (
    targetReferenceCount === 0 ||
    (preparedReferenceCount > 0 && manifest.databaseUrl !== databaseUrl)
  ) {
    blockers.push({
      code: 'DATABASE_URL_REFERENCE_MISMATCH',
      message:
        'Built pages must reference the exact versioned database URL recorded in this release plan.',
    });
  }

  const coverage = await readCoverage(options.coveragePath, site.id, blockers);
  const sitemap = await inspectSitemaps(sourceDirectory, files, site, blockers);
  const workerEntry = await inspectWorkerEntry(options.workerEntryPath, blockers);

  await ensureDirectoryPath(releaseDirectory, 'Release directory');
  const assetsDirectory = path.join(releaseDirectory, 'assets');
  await replaceAssetsDirectory(discovered, files, releaseDirectory, assetsDirectory);

  const workerConfigPath = path.join(releaseDirectory, 'wrangler.jsonc');
  const workerConfig = createWranglerConfig(
    site,
    assetsDirectory,
    workerEntry,
    manifest.productNamePlural,
  );
  const workerConfigSha256 = hashText(workerConfig);
  await writeRegularFile(workerConfigPath, workerConfig);

  const plan: ReleasePlan = {
    version: 1,
    generatedAt: new Date().toISOString(),
    site,
    preparedDirectory,
    sourceDirectory,
    releaseDirectory,
    assetsDirectory,
    manifestPath: manifestInfo.path,
    manifestSha256,
    siteConfigSha256,
    coverage,
    files,
    database: {
      localPath: databaseInfo.path,
      sizeBytes: databaseInfo.sizeBytes,
      sha256: databaseSha256,
      objectPath,
      url: databaseUrl,
      samples,
    },
    workerEntry,
    workerConfigPath,
    workerConfigSha256,
    sitemap,
    blockers: deduplicateBlockers(blockers),
  };
  await writeRegularFile(
    path.join(releaseDirectory, 'plan.json'),
    `${JSON.stringify(plan, null, 2)}\n`,
  );
  return plan;
}

export function stableJson(value: unknown): string {
  return JSON.stringify(sortJson(value));
}

export function hashJson(value: unknown): string {
  return hashText(stableJson(value));
}

export function hashText(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export function createWranglerConfig(
  site: SiteConfig,
  assetsDirectory: string,
  workerEntry: ReleaseWorkerEntry | null,
  productNamePlural = 'products',
): string {
  const origin = parseOrigin(site.origin);
  const deployment = site.deployment;
  const config: Record<string, unknown> = {
    name: validWorkerName(deployment?.workerName) ? deployment.workerName : site.id,
    compatibility_date: new Date().toISOString().slice(0, 10),
    workers_dev: origin === null,
    vars: { SITE_NAME: site.name, PRODUCT_NAME_PLURAL: productNamePlural },
    assets: {
      directory: assetsDirectory,
      ...(workerEntry === null
        ? {}
        : {
            binding: 'ASSETS',
            run_worker_first: ['/share/compare.png', '/compare', '/compare/*'],
          }),
      html_handling: 'auto-trailing-slash',
      not_found_handling: '404-page',
    },
    rules: [
      { type: 'CompiledWasm', globs: ['**/*.wasm'], fallthrough: false },
      { type: 'Data', globs: ['**/*.ttf'], fallthrough: false },
    ],
  };
  if (workerEntry !== null) config['main'] = workerEntry.path;
  if (origin !== null && workerEntry !== null) {
    config['routes'] = [{ pattern: origin.host, custom_domain: true }];
  }
  return `${JSON.stringify(config, null, 2)}\n`;
}

function parsePreparedManifest(value: unknown): ParsedManifest {
  if (!isRecord(value) || value['schemaVersion'] !== 1 || !isRecord(value['site'])) {
    throw new Error('Prepared manifest is not a recognized version 1 manifest');
  }
  const manifestSite = value['site'];
  if (!isRecord(manifestSite)) throw new Error('Prepared manifest site is invalid');
  const siteId = (manifestSite as { readonly id?: unknown }).id;
  const databaseUrl = value['databaseUrl'];
  if (
    typeof siteId !== 'string' ||
    !/^[a-z0-9][a-z0-9-]{0,63}$/.test(siteId) ||
    typeof databaseUrl !== 'string' ||
    !DATABASE_URL_PATTERN.test(databaseFilename(databaseUrl))
  ) {
    throw new Error('Prepared manifest contains an invalid site id or database URL');
  }
  const category = value['category'];
  const productNamePlural =
    isRecord(category) && typeof category['productNamePlural'] === 'string'
      ? category['productNamePlural']
      : 'products';
  return { siteId, databaseUrl, productNamePlural };
}

function snapshotSite(site: SiteConfig): SiteConfig {
  if (!isRecord(site) || typeof site.id !== 'string') throw new Error('Invalid site configuration');
  return JSON.parse(stableJson(site)) as SiteConfig;
}

function addSiteBlockers(site: SiteConfig, blockers: ReleaseBlocker[]): void {
  if (parseOrigin(site.origin) === null) {
    blockers.push({
      code: 'SITE_ORIGIN_MISSING',
      message: 'A verified HTTPS site origin is required.',
    });
  }
  if (
    typeof site.contactEmail !== 'string' ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(site.contactEmail)
  ) {
    blockers.push({
      code: 'CONTACT_EMAIL_MISSING',
      message: 'A verified contact email is required.',
    });
  }
  if (
    site.deployment === undefined ||
    !validWorkerName(site.deployment.workerName) ||
    !validBucketName(site.deployment.bucket) ||
    !validObjectPrefix(site.deployment.objectPrefix)
  ) {
    blockers.push({
      code: 'DEPLOYMENT_CONFIG_MISSING',
      message: 'A valid Worker name, R2 bucket, and object prefix are required.',
    });
  }
  if (parseDatabaseBaseUrl(site.databaseBaseUrl) === null) {
    blockers.push({
      code: 'DATABASE_BASE_URL_MISSING',
      message:
        'databaseBaseUrl must be a public HTTPS URL without credentials, query, or fragment.',
    });
  }
}

function makeDatabaseObjectPath(site: SiteConfig, digest: string): string | null {
  const prefix = site.deployment?.objectPrefix;
  if (!validObjectPrefix(prefix)) return null;
  return `${prefix}/${site.id}/catalog-${digest}.sqlite`;
}

function makeDatabaseUrl(site: SiteConfig, objectPath: string | null, digest: string): string {
  const base = parseDatabaseBaseUrl(site.databaseBaseUrl);
  if (base === null || objectPath === null) return `/data/catalog-${digest}.sqlite`;
  const encodedPath = objectPath.split('/').map(encodeURIComponent).join('/');
  return `${base}/${encodedPath}`;
}

function parseDatabaseBaseUrl(value: string | null | undefined): string | null {
  if (typeof value !== 'string') return null;
  try {
    const parsed = new URL(value);
    if (
      parsed.protocol !== 'https:' ||
      parsed.username.length > 0 ||
      parsed.password.length > 0 ||
      parsed.search.length > 0 ||
      parsed.hash.length > 0
    ) {
      return null;
    }
    return `${parsed.origin}${parsed.pathname.replace(/\/+$/, '')}`;
  } catch {
    return null;
  }
}

function parseOrigin(value: string | null): URL | null {
  if (typeof value !== 'string') return null;
  try {
    const parsed = new URL(value);
    if (
      parsed.protocol !== 'https:' ||
      parsed.username.length > 0 ||
      parsed.password.length > 0 ||
      parsed.pathname !== '/' ||
      parsed.search.length > 0 ||
      parsed.hash.length > 0
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function validWorkerName(value: unknown): value is string {
  return typeof value === 'string' && /^[a-z0-9][a-z0-9-]{0,62}$/.test(value);
}

function validBucketName(value: unknown): value is string {
  return typeof value === 'string' && /^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(value);
}

function validObjectPrefix(value: unknown): value is string {
  if (typeof value !== 'string' || value.length === 0 || value.length > 512) return false;
  return value
    .split('/')
    .every((part) => /^[A-Za-z0-9._-]+$/.test(part) && part !== '.' && part !== '..');
}

async function readDatabaseSamples(
  databasePath: string,
  sizeBytes: number,
): Promise<readonly ReleaseDatabaseSample[]> {
  if (sizeBytes < 3) return [];
  const offsets = [0, Math.floor(sizeBytes / 2), sizeBytes - 1];
  const handle = await open(databasePath, 'r');
  try {
    const samples: ReleaseDatabaseSample[] = [];
    for (const offset of offsets) {
      const byte = Buffer.alloc(1);
      const { bytesRead } = await handle.read(byte, 0, 1, offset);
      if (bytesRead !== 1) throw new Error('Could not read database verification sample');
      samples.push({ offset, hex: byte.toString('hex') });
    }
    return samples;
  } finally {
    await handle.close();
  }
}

async function readCoverage(
  coveragePath: string | undefined,
  siteId: string,
  blockers: ReleaseBlocker[],
): Promise<ReleaseCoverage> {
  const filePath = path.resolve(
    coveragePath ?? path.join(process.cwd(), 'sites', siteId, 'coverage.json'),
  );
  let info: { readonly path: string; readonly sizeBytes: number };
  try {
    info = await assertRegularFile(filePath, 'Coverage evidence');
  } catch (error) {
    if (isMissing(error)) {
      blockers.push({
        code: 'COVERAGE_EVIDENCE_MISSING',
        message:
          'Coverage evidence is required; expected status=complete with dated scope and evidence URLs.',
      });
      return {
        path: filePath,
        sha256: null,
        status: 'missing',
        checkedAt: null,
        scope: null,
        evidenceUrls: [],
      };
    }
    blockers.push({
      code: 'COVERAGE_EVIDENCE_INVALID',
      message: 'Coverage evidence must be a regular, non-symlink file.',
    });
    return {
      path: filePath,
      sha256: null,
      status: 'invalid',
      checkedAt: null,
      scope: null,
      evidenceUrls: [],
    };
  }

  const sha256 = await sha256File(info.path);
  try {
    const parsed: unknown = JSON.parse(await readFile(info.path, 'utf8'));
    if (!isRecord(parsed)) throw new Error('Coverage must be an object');
    const checkedAt = parsed['checkedAt'];
    const scope = parsed['scope'];
    const evidenceUrls = parsed['evidenceUrls'];
    const valid =
      parsed['status'] === 'complete' &&
      typeof checkedAt === 'string' &&
      Number.isFinite(Date.parse(checkedAt)) &&
      typeof scope === 'string' &&
      scope.trim().length > 0 &&
      Array.isArray(evidenceUrls) &&
      evidenceUrls.length > 0 &&
      evidenceUrls.every((url: unknown) => isHttpUrl(url));
    if (!valid) throw new Error('Coverage fields are incomplete');
    return {
      path: info.path,
      sha256,
      status: 'complete',
      checkedAt,
      scope,
      evidenceUrls,
    };
  } catch {
    blockers.push({
      code: 'COVERAGE_EVIDENCE_INCOMPLETE',
      message:
        'Coverage must have status=complete, checkedAt, scope, and at least one evidence URL.',
    });
    return {
      path: info.path,
      sha256,
      status: 'invalid',
      checkedAt: null,
      scope: null,
      evidenceUrls: [],
    };
  }
}

async function inspectSitemaps(
  sourceDirectory: string,
  files: readonly ReleaseAsset[],
  site: SiteConfig,
  blockers: ReleaseBlocker[],
): Promise<ReleaseSitemap> {
  const paths = files
    .map(({ path: relativePath }) => relativePath)
    .filter((relativePath) =>
      /^sitemap(?:[-.][a-z0-9_-]+)?\.xml$/i.test(path.posix.basename(relativePath)),
    )
    .sort();
  if (paths.length === 0) {
    blockers.push({
      code: 'SITEMAP_MISSING',
      message: 'The built site contains no sitemap XML file.',
    });
    return { paths: [], submissionUrls: [] };
  }
  const origin = parseOrigin(site.origin);
  if (origin === null) {
    return { paths, submissionUrls: [] };
  }

  const filePaths = new Set(files.map(({ path: relativePath }) => relativePath));
  const sitemapIndexPaths: string[] = [];
  for (const relativePath of paths) {
    const sourcePath = path.join(sourceDirectory, ...relativePath.split('/'));
    const info = await lstat(sourcePath);
    if (info.size > SITEMAP_LIMIT_BYTES) {
      blockers.push({
        code: 'SITEMAP_SIZE_LIMIT',
        message: `Sitemap exceeds the 50 MB uncompressed limit: ${relativePath}`,
      });
      continue;
    }
    const xml = await readFile(sourcePath, 'utf8');
    const isIndex = /<sitemapindex(?:\s|>)/i.test(xml);
    const locs = [...xml.matchAll(/<loc(?:\s[^>]*)?>\s*([^<]+?)\s*<\/loc>/gi)].map((match) =>
      (match[1] ?? '').replaceAll('&amp;', '&').trim(),
    );
    if (isIndex) sitemapIndexPaths.push(relativePath);
    if (locs.length === 0 || (!isIndex && locs.length > SITEMAP_LIMIT_URLS)) {
      blockers.push({
        code: 'SITEMAP_CONTENT_INVALID',
        message: `Sitemap has no locations or exceeds 50,000 URLs: ${relativePath}`,
      });
      continue;
    }
    for (const location of locs) {
      let url: URL;
      try {
        url = new URL(location);
      } catch {
        blockers.push({
          code: 'SITEMAP_URL_INVALID',
          message: `Sitemap contains a non-absolute URL: ${relativePath}`,
        });
        continue;
      }
      if (url.origin !== origin.origin || url.username || url.password || url.hash) {
        blockers.push({
          code: 'SITEMAP_URL_ORIGIN_MISMATCH',
          message: `Sitemap URLs must use the configured site origin: ${relativePath}`,
        });
        continue;
      }
      if (isIndex) {
        const target = sitemapPathFromUrl(url);
        if (target === null || !filePaths.has(target)) {
          blockers.push({
            code: 'SITEMAP_INDEX_TARGET_MISSING',
            message: `Sitemap index references a file that is not in the static asset output: ${relativePath}`,
          });
        }
      } else {
        const target = staticPathFromUrl(url);
        if (target === null || !filePaths.has(target)) {
          blockers.push({
            code: 'SITEMAP_TARGET_MISSING',
            message: `Sitemap references a URL without a corresponding static asset: ${relativePath}`,
          });
        }
      }
    }
  }

  const submissionPaths = sitemapIndexPaths.length > 0 ? sitemapIndexPaths : paths;
  if (sitemapIndexPaths.length > 0 && submissionPaths.length !== 1) {
    blockers.push({
      code: 'SITEMAP_INDEX_AMBIGUOUS',
      message: 'A sitemap index must have a single sitemap-index.xml entry point.',
    });
  }
  const submissionUrls = submissionPaths.map(
    (value) => `${origin.origin}/${value.split('/').map(encodeURIComponent).join('/')}`,
  );
  const robots = files.find(({ path: relativePath }) => relativePath === 'robots.txt');
  if (robots === undefined) {
    blockers.push({ code: 'ROBOTS_MISSING', message: 'The built site contains no robots.txt.' });
  } else {
    const content = await readFile(path.join(sourceDirectory, ...robots.path.split('/')), 'utf8');
    for (const url of submissionUrls) {
      if (
        !content
          .split(/\r?\n/)
          .some(
            (line) =>
              /^\s*sitemap\s*:/i.test(line) && line.slice(line.indexOf(':') + 1).trim() === url,
          )
      ) {
        blockers.push({
          code: 'ROBOTS_SITEMAP_MISSING',
          message: 'robots.txt must declare the exact sitemap URL being submitted.',
        });
      }
    }
  }
  return { paths, submissionUrls };
}

function sitemapPathFromUrl(url: URL): string | null {
  const decoded = decodePathname(url.pathname);
  if (decoded === null) return null;
  return decoded.startsWith('/') ? decoded.slice(1) : decoded;
}

function staticPathFromUrl(url: URL): string | null {
  const pathname = decodePathname(url.pathname);
  if (pathname === null) return null;
  if (pathname.endsWith('/')) return `${pathname.slice(1)}index.html`;
  const withoutRoot = pathname.slice(1);
  if (path.posix.extname(withoutRoot).length > 0) return withoutRoot;
  return `${withoutRoot}/index.html`;
}

function decodePathname(pathname: string): string | null {
  try {
    const decoded = decodeURIComponent(pathname);
    if (decoded.includes('\\') || decoded.split('/').some((part) => part === '..')) return null;
    return decoded;
  } catch {
    return null;
  }
}

async function inspectWorkerEntry(
  workerEntryPath: string | undefined,
  blockers: ReleaseBlocker[],
): Promise<ReleaseWorkerEntry | null> {
  if (workerEntryPath === undefined) {
    blockers.push({
      code: 'WORKER_ENTRY_MISSING',
      message: 'A Worker entry path for the dynamic share-image route has not been provided.',
    });
    return null;
  }
  try {
    const info = await assertRegularFile(path.resolve(workerEntryPath), 'Worker entry');
    return { ...info, sha256: await hashWorkerInputs(info.path) };
  } catch {
    blockers.push({
      code: 'WORKER_ENTRY_INVALID',
      message: 'Worker entry must be a regular non-symlink file.',
    });
    return null;
  }
}

async function copyAssets(
  discovered: readonly { readonly absolutePath: string; readonly relativePath: string }[],
  files: readonly ReleaseAsset[],
  assetsDirectory: string,
): Promise<void> {
  const expected = new Map(files.map((file) => [file.path, file]));
  for (const source of discovered) {
    const asset = expected.get(source.relativePath);
    if (asset === undefined)
      throw new Error(`Missing planned asset metadata: ${source.relativePath}`);
    const target = path.join(assetsDirectory, ...asset.path.split('/'));
    await ensureDirectoryPath(path.dirname(target), 'Release asset parent');
    try {
      const targetInfo = await lstat(target);
      if (targetInfo.isSymbolicLink() || !targetInfo.isFile()) {
        throw new Error(`Release target is not a regular file: ${asset.path}`);
      }
    } catch (error) {
      if (!isMissing(error)) throw error;
    }
    await copyFile(source.absolutePath, target);
    if ((await sha256File(target)) !== asset.sha256) {
      throw new Error(`Built site changed while copying asset: ${asset.path}`);
    }
  }
}

async function replaceAssetsDirectory(
  discovered: readonly { readonly absolutePath: string; readonly relativePath: string }[],
  files: readonly ReleaseAsset[],
  releaseDirectory: string,
  assetsDirectory: string,
): Promise<void> {
  const releaseRoot = path.resolve(releaseDirectory);
  const target = path.resolve(assetsDirectory);
  if (target !== path.join(releaseRoot, 'assets') || !isWithin(releaseRoot, target)) {
    throw new Error('Release assets directory must be inside the release directory');
  }

  const stagingDirectory = await mkdtemp(path.join(releaseRoot, '.assets-staging-'));
  let stagingInstalled = false;
  let backupDirectory: string | undefined;
  try {
    await copyAssets(discovered, files, stagingDirectory);
    const hasExistingAssets = await validateExistingAssetsDirectory(target, releaseRoot);
    if (!hasExistingAssets) {
      await rename(stagingDirectory, target);
      stagingInstalled = true;
      return;
    }

    backupDirectory = await mkdtemp(path.join(releaseRoot, '.assets-backup-'));
    await rm(backupDirectory, { recursive: true, force: true });
    await rename(target, backupDirectory);
    try {
      await rename(stagingDirectory, target);
      stagingInstalled = true;
    } catch (error) {
      try {
        await rename(backupDirectory, target);
        backupDirectory = undefined;
      } catch {
        backupDirectory = undefined;
      }
      throw error;
    }
    await rm(backupDirectory, { recursive: true, force: true });
    backupDirectory = undefined;
  } finally {
    if (!stagingInstalled) {
      await rm(stagingDirectory, { recursive: true, force: true });
    }
    if (backupDirectory !== undefined) {
      await rm(backupDirectory, { recursive: true, force: true });
    }
  }
}

async function validateExistingAssetsDirectory(
  assetsDirectory: string,
  releaseRoot: string,
): Promise<boolean> {
  try {
    const existing = await assertDirectoryPath(assetsDirectory, 'Release assets directory');
    if (!isWithin(releaseRoot, existing) || existing !== assetsDirectory) {
      throw new Error('Release assets directory resolves outside the release directory');
    }
    await discoverPublicAssets(existing, true);
    return true;
  } catch (error) {
    if (isMissing(error)) return false;
    throw error;
  }
}

async function writeRegularFile(filePath: string, contents: string): Promise<void> {
  try {
    const info = await lstat(filePath);
    if (info.isSymbolicLink() || !info.isFile())
      throw new Error(`Release file is not regular: ${filePath}`);
  } catch (error) {
    if (!isMissing(error)) throw error;
  }
  await writeFile(filePath, contents, { encoding: 'utf8', mode: 0o600 });
}

function sortJson(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortJson);
  if (isRecord(value)) {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, sortJson(value[key])]),
    );
  }
  return value;
}

function isHttpUrl(value: unknown): value is string {
  if (typeof value !== 'string') return false;
  try {
    const parsed = new URL(value);
    return (
      (parsed.protocol === 'https:' || parsed.protocol === 'http:') && parsed.hostname.length > 0
    );
  } catch {
    return false;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function deduplicateBlockers(blockers: readonly ReleaseBlocker[]): ReleaseBlocker[] {
  const seen = new Set<string>();
  return blockers.filter(({ code, message }) => {
    const key = `${code}\n${message}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function isMissing(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { readonly code?: unknown }).code === 'ENOENT'
  );
}
