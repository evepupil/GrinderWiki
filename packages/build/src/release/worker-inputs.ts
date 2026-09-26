import { createRequire } from 'node:module';
import { lstat, readFile, realpath } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHash as createDigest } from 'node:crypto';

const SOURCE_EXTENSIONS = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.css'] as const;
const RESOLVABLE_EXTENSIONS = [...SOURCE_EXTENSIONS, '.json'] as const;
const ASSET_EXTENSION = /\.(?:wasm|ttf|otf|woff2?|css)$/iu;
const IMPORT_PATTERN = /\b(?:import|export)\s+(?:[^'";]*?\sfrom\s*)?['"]([^'"]+)['"]/gu;
const DYNAMIC_IMPORT_PATTERN = /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/gu;

interface WorkerInput {
  readonly name: string;
  readonly path: string;
}

export async function hashWorkerInputs(entryPath: string): Promise<string> {
  const entry = await resolveRegularFile(path.resolve(entryPath), 'Worker entry');
  const moduleRoot = await findModuleRoot(path.dirname(entry));
  const inputs = new Map<string, WorkerInput>();
  const pending = [entry];

  while (pending.length > 0) {
    const current = pending.pop();
    if (current === undefined || inputs.has(current)) continue;
    const relativeName = stableLocalName(moduleRoot, current);
    inputs.set(current, { name: relativeName, path: current });

    if (!isSourceFile(current)) continue;
    const source = await readFile(current, 'utf8');
    for (const specifier of importSpecifiers(source)) {
      if (specifier.startsWith('.')) {
        pending.push(await resolveLocalImport(current, specifier));
      } else if (ASSET_EXTENSION.test(specifier)) {
        const asset = await resolvePackageAsset(current, specifier);
        addInput(inputs, asset, `package/${specifier}`);
      }
    }
  }

  const packageJson = await findNearestFile(moduleRoot, 'package.json');
  if (packageJson !== null) addInput(inputs, packageJson, 'module/package.json');
  const lockfile = await findNearestFile(moduleRoot, 'pnpm-lock.yaml');
  if (lockfile !== null) addInput(inputs, lockfile, 'workspace/pnpm-lock.yaml');

  const hash = createDigest('sha256');
  const ordered = [...inputs.values()].sort((left, right) =>
    left.name.localeCompare(right.name, 'en-US'),
  );
  for (const input of ordered) {
    hash.update(input.name);
    hash.update('\0');
    hash.update(await readFile(input.path));
    hash.update('\0');
  }
  return hash.digest('hex');
}

function addInput(inputs: Map<string, WorkerInput>, filePath: string, name: string): void {
  if (!inputs.has(filePath)) inputs.set(filePath, { name, path: filePath });
}

function importSpecifiers(source: string): string[] {
  const result: string[] = [];
  for (const pattern of [IMPORT_PATTERN, DYNAMIC_IMPORT_PATTERN]) {
    for (const match of source.matchAll(pattern)) {
      const specifier = match[1];
      if (specifier !== undefined) result.push(specifier);
    }
  }
  return [...new Set(result)];
}

function isSourceFile(filePath: string): boolean {
  return SOURCE_EXTENSIONS.includes(
    path.extname(filePath).toLowerCase() as (typeof SOURCE_EXTENSIONS)[number],
  );
}

async function resolveLocalImport(fromFile: string, specifier: string): Promise<string> {
  const requested = path.resolve(path.dirname(fromFile), specifier);
  const candidates = [requested];
  const extension = path.extname(requested).toLowerCase();
  if (extension === '.js' || extension === '.jsx' || extension === '.mjs' || extension === '.cjs') {
    const stem = requested.slice(0, -extension.length);
    candidates.push(...RESOLVABLE_EXTENSIONS.map((candidate) => `${stem}${candidate}`));
  } else if (extension.length === 0) {
    candidates.push(...RESOLVABLE_EXTENSIONS.map((candidate) => `${requested}${candidate}`));
  }
  candidates.push(
    ...RESOLVABLE_EXTENSIONS.map((candidate) => path.join(requested, `index${candidate}`)),
  );

  for (const candidate of candidates) {
    try {
      return await resolveRegularFile(candidate, `Worker import ${specifier}`);
    } catch (error) {
      if (!isMissing(error)) throw error;
    }
  }
  throw new Error(`Worker import could not be resolved: ${specifier}`);
}

async function resolvePackageAsset(fromFile: string, specifier: string): Promise<string> {
  try {
    const resolver = createRequire(pathToFileURL(fromFile));
    return await resolveRegularFile(resolver.resolve(specifier), `Worker asset ${specifier}`);
  } catch (error) {
    throw new Error(`Worker asset could not be resolved: ${specifier}`, { cause: error });
  }
}

async function resolveRegularFile(filePath: string, label: string): Promise<string> {
  const info = await lstat(filePath);
  if (info.isSymbolicLink() || !info.isFile()) throw new Error(`${label} must be a regular file`);
  return realpath(filePath);
}

async function findModuleRoot(startDirectory: string): Promise<string> {
  const packageJson = await findNearestFile(startDirectory, 'package.json');
  return packageJson === null ? startDirectory : path.dirname(packageJson);
}

async function findNearestFile(startDirectory: string, fileName: string): Promise<string | null> {
  let current = path.resolve(startDirectory);
  for (;;) {
    const candidate = path.join(current, fileName);
    try {
      return await resolveRegularFile(candidate, fileName);
    } catch (error) {
      if (!isMissing(error)) throw error;
    }
    const parent = path.dirname(current);
    if (parent === current) return null;
    current = parent;
  }
}

function stableLocalName(root: string, filePath: string): string {
  const relative = path.relative(root, filePath).split(path.sep).join('/');
  return relative.startsWith('../') || relative === '..'
    ? `external/${relative}`
    : `local/${relative}`;
}

function isMissing(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { readonly code?: unknown }).code === 'ENOENT'
  );
}
