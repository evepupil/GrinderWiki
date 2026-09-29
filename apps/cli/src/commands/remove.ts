import { openCatalog } from "@wiki-forge/storage";
import type { SiteContext } from "../site-config.js";
import { runBackup } from "./backup.js";

// 从主库删掉产品（例如核实后发现美国买不到、超出这一轮收集范围的型号）。删之前先备份一次。

export interface RemoveResult {
  readonly backupPath: string;
  readonly removed: readonly string[];
  readonly missing: readonly string[];
}

export async function runRemove(site: SiteContext, slugs: readonly string[]): Promise<RemoveResult> {
  if (slugs.length === 0) throw new Error("要删的产品用 --slug 指定，可以写多个");
  const backupPath = await runBackup(site, undefined);
  const store = openCatalog(site.databasePath, site.siteId);
  try {
    const removed: string[] = [];
    const missing: string[] = [];
    for (const slug of slugs) (store.deleteProduct(slug) ? removed : missing).push(slug);
    return { backupPath, removed, missing };
  } finally {
    store.close();
  }
}
