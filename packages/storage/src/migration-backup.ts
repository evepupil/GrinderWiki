import { randomUUID } from 'node:crypto';
import { mkdirSync, statSync, unlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';
import Database from 'better-sqlite3';
import type DatabaseConstructor from 'better-sqlite3';
import { verifySchema } from './migrations.js';

type SqliteDatabase = DatabaseConstructor.Database;

function errorHasCode(error: unknown, code: string): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === code;
}

function assertMissing(filePath: string): void {
  try {
    statSync(filePath);
  } catch (error) {
    if (errorHasCode(error, 'ENOENT')) return;
    throw error;
  }
  throw new Error(`Migration backup already exists: ${filePath}`);
}

function removeIfPresent(filePath: string): void {
  try {
    unlinkSync(filePath);
  } catch (error) {
    if (!errorHasCode(error, 'ENOENT')) throw error;
  }
}

function verifyQuickCheck(database: SqliteDatabase): void {
  const checks = database.prepare('PRAGMA quick_check').all() as {
    readonly quick_check: string;
  }[];
  if (checks.length !== 1 || checks[0]?.quick_check !== 'ok') {
    throw new Error('SQLite migration backup failed quick_check');
  }
}

export function createMigrationBackup(
  database: SqliteDatabase,
  databasePath: string,
  siteId: string,
): string {
  const directory = join(dirname(databasePath), 'migration-backups');
  mkdirSync(directory, { recursive: true });
  const backupPath = join(directory, `${randomUUID()}.sqlite`);
  assertMissing(backupPath);

  try {
    database.prepare('VACUUM INTO ?').run(backupPath);
    const backup = new Database(backupPath, { readonly: true, fileMustExist: true });
    try {
      verifyQuickCheck(backup);
      verifySchema(backup, siteId);
    } finally {
      backup.close();
    }
    return backupPath;
  } catch (error) {
    removeIfPresent(backupPath);
    throw error;
  }
}
