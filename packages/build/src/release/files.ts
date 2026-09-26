import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { lstat, mkdir, realpath, readdir } from 'node:fs/promises';
import path from 'node:path';

export interface DiscoveredFile {
  readonly absolutePath: string;
  readonly relativePath: string;
  readonly sizeBytes: number;
}

const EXCLUDED_DIRECTORY = /^(?:backup|backups|log|logs)$/i;
const EXCLUDED_FILE =
  /^(?:manifest(?:\.[^.]+)?\.json|.*\.(?:sqlite(?:-wal|-shm)?|sqlite3|db3?|log|bak|backup))$/i;
const TEXT_FILE = /\.(?:html?|js|mjs|cjs|css|json|xml|txt|svg|map)$/i;

export function isExcludedRelativePath(relativePath: string): boolean {
  const segments = relativePath.split('/');
  if (segments.slice(0, -1).some((segment) => EXCLUDED_DIRECTORY.test(segment))) return true;
  return EXCLUDED_FILE.test(segments.at(-1) ?? '');
}

export async function assertDirectoryPath(directory: string, label: string): Promise<string> {
  const absolute = path.resolve(directory);
  await assertNoSymlinkComponents(absolute, label);
  const info = await lstat(absolute);
  if (info.isSymbolicLink() || !info.isDirectory()) {
    throw new Error(`${label} must be a regular directory`);
  }
  const actual = await realpath(absolute);
  if (actual !== absolute) throw new Error(`${label} resolves through a symlink`);
  return actual;
}

export async function assertRegularFile(
  filePath: string,
  label: string,
  root?: string,
): Promise<{ readonly path: string; readonly sizeBytes: number }> {
  const absolute = path.resolve(filePath);
  await assertNoSymlinkComponents(absolute, label);
  const info = await lstat(absolute);
  if (info.isSymbolicLink() || !info.isFile()) throw new Error(`${label} must be a regular file`);
  if (!Number.isSafeInteger(info.size) || info.size < 0) {
    throw new Error(`${label} has an unsupported size`);
  }
  const actual = await realpath(absolute);
  if (actual !== absolute) throw new Error(`${label} resolves through a symlink`);
  if (root !== undefined && !isWithin(path.resolve(root), actual)) {
    throw new Error(`${label} escapes its source directory`);
  }
  return { path: actual, sizeBytes: info.size };
}

export async function ensureDirectoryPath(directory: string, label: string): Promise<void> {
  const absolute = path.resolve(directory);
  const parsed = path.parse(absolute);
  const segments = absolute.slice(parsed.root.length).split(path.sep).filter(Boolean);
  let current = parsed.root;
  for (const segment of segments) {
    current = path.join(current, segment);
    try {
      const info = await lstat(current);
      if (info.isSymbolicLink() || !info.isDirectory()) {
        throw new Error(`${label} contains a non-directory or symbolic link: ${current}`);
      }
    } catch (error) {
      if (!isMissing(error)) throw error;
      await mkdir(current);
    }
  }
}

export async function discoverPublicAssets(
  root: string,
  includeExcluded = false,
): Promise<readonly DiscoveredFile[]> {
  const realRoot = await assertDirectoryPath(root, 'Built site directory');
  const result: DiscoveredFile[] = [];
  const visit = async (directory: string, relativeDirectory: string): Promise<void> => {
    const entries = await readdir(directory, { withFileTypes: true });
    entries.sort((left, right) => left.name.localeCompare(right.name, 'en-US'));
    for (const entry of entries) {
      const absolutePath = path.join(directory, entry.name);
      const relativePath = toPosixPath(path.join(relativeDirectory, entry.name));
      const info = await lstat(absolutePath);
      if (info.isSymbolicLink()) throw new Error(`Symbolic link in built site: ${relativePath}`);
      if (info.isDirectory()) {
        if (includeExcluded || !isExcludedRelativePath(`${relativePath}/placeholder`)) {
          const resolved = await realpath(absolutePath);
          if (!isWithin(realRoot, resolved)) {
            throw new Error(`Built site directory escapes its root: ${relativePath}`);
          }
          await visit(absolutePath, path.join(relativeDirectory, entry.name));
        }
        continue;
      }
      if (!info.isFile()) throw new Error(`Unsupported built site entry: ${relativePath}`);
      const resolved = await realpath(absolutePath);
      if (!isWithin(realRoot, resolved))
        throw new Error(`Built site file escapes its root: ${relativePath}`);
      if (!includeExcluded && isExcludedRelativePath(relativePath)) continue;
      if (!Number.isSafeInteger(info.size) || info.size < 0) {
        throw new Error(`Unsupported file size: ${relativePath}`);
      }
      result.push({ absolutePath: resolved, relativePath, sizeBytes: info.size });
    }
  };
  await visit(realRoot, '');
  result.sort((left, right) => left.relativePath.localeCompare(right.relativePath, 'en-US'));
  return result;
}

export async function sha256File(filePath: string): Promise<string> {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(filePath)) {
    hash.update(chunk as Buffer);
  }
  return hash.digest('hex');
}

export async function scanFileForTokens(
  filePath: string,
  tokens: readonly string[],
): Promise<ReadonlyMap<string, number>> {
  const counts = new Map(tokens.map((token) => [token, 0]));
  if (tokens.length === 0 || !TEXT_FILE.test(filePath)) return counts;
  const maxLength = Math.max(...tokens.map((token) => Buffer.byteLength(token)));
  let carry = Buffer.alloc(0);
  for await (const chunk of createReadStream(filePath)) {
    const bytes = Buffer.concat([carry, chunk as Buffer]);
    const text = bytes.toString('utf8');
    for (const token of tokens) {
      let index = 0;
      while ((index = text.indexOf(token, index)) !== -1) {
        counts.set(token, (counts.get(token) ?? 0) + 1);
        index += token.length;
      }
    }
    carry = bytes.subarray(Math.max(0, bytes.length - maxLength + 1));
  }
  return counts;
}

export function isWithin(root: string, candidate: string): boolean {
  const relativePath = path.relative(root, candidate);
  return (
    relativePath === '' ||
    (relativePath !== '..' &&
      !relativePath.startsWith(`..${path.sep}`) &&
      !path.isAbsolute(relativePath))
  );
}

export function toPosixPath(value: string): string {
  return value.split(path.sep).join('/');
}

export function safeRelativePath(value: string): boolean {
  if (value.length === 0 || value.includes('\\') || value.startsWith('/')) return false;
  const segments = value.split('/');
  return segments.every((segment) => segment.length > 0 && segment !== '.' && segment !== '..');
}

async function assertNoSymlinkComponents(absolute: string, label: string): Promise<void> {
  const parsed = path.parse(absolute);
  const segments = absolute.slice(parsed.root.length).split(path.sep).filter(Boolean);
  let current = parsed.root;
  for (const segment of segments) {
    current = path.join(current, segment);
    try {
      if ((await lstat(current)).isSymbolicLink())
        throw new Error(`${label} contains a symbolic link`);
    } catch (error) {
      if (!isMissing(error)) throw error;
      break;
    }
  }
}

function isMissing(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { readonly code?: unknown }).code === 'ENOENT'
  );
}
