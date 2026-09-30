import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { PageHashes } from "@wiki-forge/build";
import type { SiteContext } from "./site-config.js";

// 发布留在本机的记录：上次通知搜索引擎时每个网页的内容摘要，下次只通知变了的网页。
// 放在 artifacts/deploy/<站点>/，不进仓库；删掉了下次就把全部网页通知一遍，没有别的影响。

function stateFile(site: SiteContext): string {
  return path.join(site.projectRoot, "artifacts", "deploy", site.siteId, "indexnow-pages.json");
}

export function readNotifiedPages(site: SiteContext): PageHashes {
  const file = stateFile(site);
  if (!existsSync(file)) return {};
  const parsed = JSON.parse(readFileSync(file, "utf8")) as unknown;
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return {};
  return Object.fromEntries(
    Object.entries(parsed).filter((entry): entry is [string, string] => typeof entry[1] === "string"),
  );
}

export function writeNotifiedPages(site: SiteContext, pages: PageHashes): void {
  const file = stateFile(site);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(pages, null, 2)}\n`);
}
