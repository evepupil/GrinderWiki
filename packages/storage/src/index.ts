import { closeSync, mkdirSync, openSync, realpathSync, statSync, unlinkSync } from "node:fs";
import { dirname, resolve } from "node:path";
import Database from "better-sqlite3";
import type DatabaseConstructor from "better-sqlite3";
import type {
  BrandImageInput,
  BrandLogoEntry,
  BrandRecord,
  CategoryDefinition,
  FactsPatch,
  ProductInput,
  StoredProduct,
} from "@wiki-forge/catalog";
import { backupCatalog } from "./backup.js";
import { readAndInspectBrandImage, readAndInspectImages } from "./images.js";
import { assertCurrentSchema, initializeSchema, upgradeSchema, verifySchema } from "./migrations.js";
import { createMigrationBackup } from "./migration-backup.js";
import { CatalogRepository, type BrandImages, type FactsAddResult, type StoredBrand } from "./repository.js";

// 本机主库的唯一入口。命令只通过这里读写，不直接写 SQL。

/** 品牌资料，可以顺带标志图。 */
export type BrandWithImages = BrandRecord & {
  readonly logo?: BrandImageInput | null;
  readonly icon?: BrandImageInput | null;
};

async function readBrandImages(
  brand: { readonly logo?: BrandImageInput | null; readonly icon?: BrandImageInput | null },
  imageBaseDirectory: string,
): Promise<BrandImages> {
  return {
    ...(brand.logo ? { logo: await readAndInspectBrandImage(brand.logo, imageBaseDirectory) } : {}),
    ...(brand.icon ? { icon: await readAndInspectBrandImage(brand.icon, imageBaseDirectory) } : {}),
  };
}

export type { FactsAddResult } from "./repository.js";

export interface OpenCatalogOptions {
  readonly readonly?: boolean;
}

export interface CatalogStore {
  /** 保存一款已检查过的产品，图片路径相对 imageBaseDirectory；同一款再存就是整体更新。 */
  saveProduct(product: ProductInput, category: CategoryDefinition, imageBaseDirectory: string): Promise<void>;
  /** 保存品牌资料；带了标志图的一起存，图片路径相对 imageBaseDirectory。 */
  saveBrands(brands: readonly BrandWithImages[], imageBaseDirectory?: string): Promise<void>;
  /** 给已有品牌补标志图。 */
  saveBrandLogos(entries: readonly BrandLogoEntry[], imageBaseDirectory: string): Promise<void>;
  /** 给已入库的产品补参数，不动图片、来源和别的参数；已有的默认不动，replace 为真才覆盖。 */
  addFacts(patches: readonly FactsPatch[], category: CategoryDefinition, replace?: boolean): FactsAddResult[];
  /** 删掉一款产品；主库里没有这款时返回 false。 */
  deleteProduct(slug: string): boolean;
  readProducts(): StoredProduct[];
  readBrands(): StoredBrand[];
  backup(destination: string): Promise<string>;
  close(): void;
}

function errorHasCode(error: unknown, code: string): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === code;
}

function removeCreatedDatabase(databasePath: string): void {
  for (const suffix of ["", "-journal", "-wal", "-shm"]) {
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

  async saveProduct(product: ProductInput, category: CategoryDefinition, imageBaseDirectory: string): Promise<void> {
    this.assertWritable();
    const images = await readAndInspectImages(product.images, imageBaseDirectory);
    const definitions = new Map(category.parameters.map((definition) => [definition.key, definition]));
    this.repository.saveProduct(product, images, definitions);
  }

  addFacts(patches: readonly FactsPatch[], category: CategoryDefinition, replace = false): FactsAddResult[] {
    this.assertWritable();
    const definitions = new Map(category.parameters.map((definition) => [definition.key, definition]));
    return patches.map((patch) => {
      try {
        return this.repository.addFacts(patch.slug, patch.facts, definitions, replace);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return { slug: patch.slug, added: [], replaced: [], kept: [], error: message };
      }
    });
  }

  deleteProduct(slug: string): boolean {
    this.assertWritable();
    return this.repository.deleteProduct(slug);
  }

  async saveBrands(brands: readonly BrandWithImages[], imageBaseDirectory = "."): Promise<void> {
    this.assertWritable();
    const images = new Map<string, BrandImages>();
    for (const brand of brands) images.set(brand.name, await readBrandImages(brand, imageBaseDirectory));
    this.repository.saveBrands(brands, images);
  }

  async saveBrandLogos(entries: readonly BrandLogoEntry[], imageBaseDirectory: string): Promise<void> {
    this.assertWritable();
    const images = new Map<string, BrandImages>();
    for (const entry of entries) images.set(entry.brand, await readBrandImages(entry, imageBaseDirectory));
    this.repository.saveBrandImages(images);
  }

  readProducts(): StoredProduct[] {
    this.assertReadable();
    return this.repository.readProducts();
  }

  readBrands(): StoredBrand[] {
    this.assertReadable();
    return this.repository.readBrands();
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
    if (this.closed) throw new Error("Catalog store is closed");
  }

  /** 只读打开的旧版本主库能备份，但不能按新结构读产品。 */
  private assertReadable(): void {
    this.assertOpen();
    assertCurrentSchema(this.database);
  }

  private assertWritable(): void {
    this.assertOpen();
    if (this.readonlyMode) throw new Error("Cannot write through a read-only catalog");
  }
}

/**
 * 打开主库：文件不存在就新建；写入模式下旧版本自动升级（升级前先备份一份）；
 * 只读模式不升级，旧版本只能备份，读产品前要先用写入模式打开一次。
 */
/** 主库被别的命令占着写的时候，最多等这么久。 */
const LOCK_WAIT_MS = 30_000;

export function openCatalog(databasePath: string, siteId: string, options?: OpenCatalogOptions): CatalogStore {
  if (databasePath.length === 0) throw new Error("Database path must not be empty");
  if (siteId.trim().length === 0 || siteId.includes("\0")) {
    throw new Error("Site id must be a non-empty string");
  }

  const readonlyMode = options?.readonly === true;
  const requestedPath = resolve(databasePath);
  let created = false;
  if (!readonlyMode) {
    mkdirSync(dirname(requestedPath), { recursive: true });
    try {
      const descriptor = openSync(requestedPath, "wx", 0o600);
      closeSync(descriptor);
      created = true;
    } catch (error) {
      if (!errorHasCode(error, "EEXIST")) throw error;
    }
  }

  const canonicalPath = realpathSync(requestedPath);
  if (!statSync(canonicalPath).isFile()) {
    if (created) removeCreatedDatabase(canonicalPath);
    throw new Error("Database path must refer to a regular file");
  }

  let database: DatabaseConstructor.Database | undefined;
  try {
    // 几路入库、导出可能同时打开主库；拿不到锁时最多等 30 秒，别直接报「数据库被锁住」。
    database = new Database(canonicalPath, {
      fileMustExist: true,
      timeout: LOCK_WAIT_MS,
      ...(readonlyMode ? { readonly: true } : {}),
    });
    database.pragma("foreign_keys = ON");
    if (readonlyMode) database.pragma("query_only = ON");

    const foreignKeys = database.prepare("PRAGMA foreign_keys").get() as { readonly foreign_keys: number } | undefined;
    if (foreignKeys?.foreign_keys !== 1) {
      throw new Error("Could not enable SQLite foreign key enforcement");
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

export { inspectLogoShape, readAndInspectBrandImage, readAndInspectImages, type LogoShape } from "./images.js";
export { SCHEMA_VERSION } from "./migrations.js";
export type { StoredBrand } from "./repository.js";
