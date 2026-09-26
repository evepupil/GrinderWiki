import { randomUUID } from 'node:crypto';
import { lstat, link, open, realpath, unlink } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import Database from 'better-sqlite3';
import type DatabaseConstructor from 'better-sqlite3';
import { verifySchema } from './migrations.js';

type Database = DatabaseConstructor.Database;

function errorHasCode(error: unknown, code: string): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === code;
}

function pathsEqual(left: string, right: string): boolean {
  if (process.platform === 'win32') return left.toLowerCase() === right.toLowerCase();
  return left === right;
}

async function assertDoesNotExist(filePath: string): Promise<void> {
  try {
    await lstat(filePath);
  } catch (error) {
    if (errorHasCode(error, 'ENOENT')) return;
    throw error;
  }
  throw new Error(`Backup destination already exists: ${filePath}`);
}

function verifyBackup(filePath: string, siteId: string): void {
  const backup = new Database(filePath, { readonly: true, fileMustExist: true });
  try {
    const checks = backup.prepare('PRAGMA integrity_check').all() as {
      readonly integrity_check: string;
    }[];
    if (checks.length !== 1 || checks[0]?.integrity_check !== 'ok') {
      throw new Error('SQLite backup failed integrity_check');
    }
    verifySchema(backup, siteId);
  } finally {
    backup.close();
  }
}

interface TemporaryFile {
  readonly path: string;
  owned: boolean;
}

async function cleanupTemporaryFile(file: TemporaryFile): Promise<void> {
  if (!file.owned) return;
  try {
    await unlink(file.path);
    file.owned = false;
  } catch {
    // Cleanup is best-effort; the original backup error remains more useful.
  }
}

export async function backupCatalog(
  database: Database,
  databasePath: string,
  siteId: string,
  destination: string,
): Promise<string> {
  if (destination.trim().length === 0) {
    throw new Error('Backup destination must not be empty');
  }

  const requestedPath = resolve(destination);
  const parentDirectory = await realpath(dirname(requestedPath));
  const destinationPath = join(parentDirectory, basename(requestedPath));
  if (pathsEqual(destinationPath, databasePath)) {
    throw new Error('Backup destination must not point to the primary database');
  }
  await assertDoesNotExist(destinationPath);

  let temporaryFile: TemporaryFile | undefined;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const candidate = join(
      parentDirectory,
      `.${basename(destinationPath)}.backup-${randomUUID()}.tmp`,
    );
    try {
      const handle = await open(candidate, 'wx', 0o600);
      temporaryFile = { path: candidate, owned: true };
      await handle.close();
      break;
    } catch (error) {
      if (errorHasCode(error, 'EEXIST')) continue;
      if (temporaryFile !== undefined) await cleanupTemporaryFile(temporaryFile);
      throw error;
    }
  }
  if (temporaryFile === undefined) {
    throw new Error('Could not reserve a temporary SQLite backup file');
  }
  const temporary = temporaryFile;

  try {
    await database.backup(temporary.path);
    verifyBackup(temporary.path, siteId);
    await link(temporary.path, destinationPath);
    try {
      await unlink(temporary.path);
      temporary.owned = false;
    } catch {
      // The linked destination is complete; a failed unlink must not invalidate it.
    }
    return destination;
  } catch (error) {
    await cleanupTemporaryFile(temporary);
    throw error;
  }
}
