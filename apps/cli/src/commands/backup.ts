import { randomBytes } from "node:crypto";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { openCatalog } from "@wiki-forge/storage";
import type { SiteContext } from "../site-config.js";

// 备份主库（功能 18.4）：只读打开，用 SQLite 自带的备份接口写一个新文件并校验，不覆盖已有文件。

export async function runBackup(site: SiteContext, out: string | undefined): Promise<string> {
  const destination = out === undefined ? defaultBackupPath(site.backupsDirectory) : path.resolve(out);
  mkdirSync(path.dirname(destination), { recursive: true });
  const store = openCatalog(site.databasePath, site.siteId, { readonly: true });
  try {
    return path.resolve(await store.backup(destination));
  } finally {
    store.close();
  }
}

/** 文件名用 UTC 时间加随机后缀，同一秒备份两次也不会撞名。 */
export function defaultBackupPath(backupsDirectory: string): string {
  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  return path.join(backupsDirectory, `${timestamp}-${randomBytes(4).toString("hex")}.sqlite`);
}
