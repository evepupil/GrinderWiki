import { randomBytes } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { openCatalog } from '@wiki-forge/storage';
import type { SiteContext } from '../site-config.js';

export interface BackupOptions {
  readonly site: SiteContext;
  readonly out: string | undefined;
}

export interface BackupReport {
  readonly destination: string;
}

/** Open the existing primary database read-only and write a verified backup. */
export async function runBackup(options: BackupOptions): Promise<BackupReport> {
  const destination =
    options.out === undefined
      ? defaultBackupPath(options.site.backupsDirectory)
      : path.resolve(options.out);
  mkdirSync(path.dirname(destination), { recursive: true });

  const store = openCatalog(options.site.databasePath, options.site.siteId, { readonly: true });
  try {
    const written = await store.backup(destination);
    return { destination: path.resolve(written) };
  } finally {
    store.close();
  }
}

/**
 * Timestamped, unique backup name. The timestamp is UTC and the random suffix
 * keeps two backups taken in the same second from colliding.
 */
export function defaultBackupPath(backupsDirectory: string): string {
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const suffix = randomBytes(4).toString('hex');
  return path.join(backupsDirectory, `${timestamp}-${suffix}.sqlite`);
}
