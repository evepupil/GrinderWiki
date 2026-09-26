import { closeSync, mkdirSync, openSync, realpathSync, statSync, unlinkSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import Database from 'better-sqlite3';
import type DatabaseConstructor from 'better-sqlite3';
import type { CategoryDefinition, ProductInput, StoredProduct } from '@wiki-forge/catalog';
import { backupCatalog } from './backup.js';
import { CatalogRepository } from './repository.js';
import { initializeSchema, upgradeSchema, verifySchema } from './migrations.js';
import { createMigrationBackup } from './migration-backup.js';

export interface OpenCatalogOptions {
  readonly readonly?: boolean;
}

export interface CatalogStore {
  saveProduct(
    input: ProductInput,
    category: CategoryDefinition,
    imageBaseDirectory: string,
  ): Promise<void>;
  readProducts(): StoredProduct[];
  backup(destination: string): Promise<string>;
  close(): void;
}

function errorHasCode(error: unknown, code: string): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === code;
}

function removeCreatedDatabase(databasePath: string): void {
  for (const suffix of ['', '-journal', '-wal', '-shm']) {
    try {
      unlinkSync(`${databasePath}${suffix}`);
    } catch {
      // Initialization failed; cleanup is best-effort and must not mask the cause.
    }
  }
}

class SqliteCatalogStore implements CatalogStore {
  private readonly repository: CatalogRepository;
  private closed = false;

  constructor(
    private readonly database: DatabaseConstructor.Database,
    private readonly databasePath: string,
    private readonly siteId: string,
    private readonly readonlyMode: boolean,
  ) {
    this.repository = new CatalogRepository(database);
  }

  async saveProduct(
    input: ProductInput,
    category: CategoryDefinition,
    imageBaseDirectory: string,
  ): Promise<void> {
    this.assertOpen();
    if (this.readonlyMode) throw new Error('Cannot save products through a read-only catalog');
    await this.repository.saveProduct(input, category, imageBaseDirectory);
  }

  readProducts(): StoredProduct[] {
    this.assertOpen();
    return this.repository.readProducts();
  }

  backup(destination: string): Promise<string> {
    this.assertOpen();
    return backupCatalog(this.database, this.databasePath, this.siteId, destination);
  }

  close(): void {
    if (this.closed) return;
    this.database.close();
    this.closed = true;
  }

  private assertOpen(): void {
    if (this.closed) throw new Error('Catalog store is closed');
  }
}

export function openCatalog(
  databasePath: string,
  siteId: string,
  options?: OpenCatalogOptions,
): CatalogStore {
  if (databasePath.length === 0) throw new Error('Database path must not be empty');
  if (siteId.trim().length === 0 || siteId.includes('\0')) {
    throw new Error('Site id must be a non-empty string');
  }

  const readonlyMode = options?.readonly === true;
  const requestedPath = resolve(databasePath);
  let created = false;
  if (!readonlyMode) {
    mkdirSync(dirname(requestedPath), { recursive: true });
    try {
      const descriptor = openSync(requestedPath, 'wx', 0o600);
      closeSync(descriptor);
      created = true;
    } catch (error) {
      if (!errorHasCode(error, 'EEXIST')) throw error;
    }
  }

  const canonicalPath = realpathSync(requestedPath);
  if (!statSync(canonicalPath).isFile()) {
    if (created) removeCreatedDatabase(canonicalPath);
    throw new Error('Database path must refer to a regular file');
  }

  let database: DatabaseConstructor.Database | undefined;
  try {
    database = new Database(canonicalPath, {
      fileMustExist: true,
      ...(readonlyMode ? { readonly: true } : {}),
    });
    database.pragma('foreign_keys = ON');
    if (readonlyMode) database.pragma('query_only = ON');

    const foreignKeys = database.prepare('PRAGMA foreign_keys').get() as
      { readonly foreign_keys: number } | undefined;
    if (foreignKeys?.foreign_keys !== 1) {
      throw new Error('Could not enable SQLite foreign key enforcement');
    }

    if (created) initializeSchema(database, siteId);
    else if (readonlyMode) verifySchema(database, siteId);
    else {
      const activeDatabase = database;
      upgradeSchema(activeDatabase, siteId, () => {
        createMigrationBackup(activeDatabase, canonicalPath, siteId);
      });
    }

    return new SqliteCatalogStore(database, canonicalPath, siteId, readonlyMode);
  } catch (error) {
    database?.close();
    if (created) removeCreatedDatabase(canonicalPath);
    throw error;
  }
}

export type {
  Availability,
  CategoryDefinition,
  FormattedFact,
  ImageInput,
  NumericRange,
  ParameterDefinition,
  ParameterValue,
  PreparedSiteManifest,
  ProductFact,
  ProductInput,
  PublicImage,
  PublicProduct,
  SiteConfig,
  SourceEvidence,
  SqlPlan,
  StoredImage,
  StoredProduct,
  Unit,
  UnresolvedFact,
  CatalogPage,
  CatalogQuery,
  CatalogQueryPlans,
} from '@wiki-forge/catalog';
