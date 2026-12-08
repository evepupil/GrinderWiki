import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { PageHashes } from "@wiki-forge/build";
import type { SiteContext } from "./site-config.js";

// 发布留在本机的记录：
// 1. indexnow-pages.json：上次通知搜索引擎时每个网页的内容摘要，下次只通知变了的网页。
// 2. dataset-release.json：上次发布数据集到 GitHub Release 的内容指纹与标签，内容未变时自动跳过。
// 都放在 artifacts/deploy/<站点>/，不进仓库；删掉了只影响去重，不影响正确性。

function stateDirectory(site: SiteContext): string {
  return path.join(site.projectRoot, "artifacts", "deploy", site.siteId);
}

function stateFile(site: SiteContext): string {
  return path.join(stateDirectory(site), "indexnow-pages.json");
}

function datasetStateFile(site: SiteContext): string {
  return path.join(stateDirectory(site), "dataset-release.json");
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

export interface DatasetReleaseState {
  readonly githubRepo: string;
  readonly tag: string;
  readonly url: string;
  readonly contentHash: string;
  readonly publishedAt: string;
  readonly productCount: number;
  readonly brandCount: number;
}

function isDatasetReleaseState(value: unknown): value is DatasetReleaseState {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record["githubRepo"] === "string" &&
    typeof record["tag"] === "string" &&
    typeof record["url"] === "string" &&
    typeof record["contentHash"] === "string" &&
    typeof record["publishedAt"] === "string" &&
    typeof record["productCount"] === "number" &&
    typeof record["brandCount"] === "number"
  );
}

export function readDatasetReleaseState(site: SiteContext): DatasetReleaseState | null {
  const file = datasetStateFile(site);
  if (!existsSync(file)) return null;
  try {
    const parsed = JSON.parse(readFileSync(file, "utf8")) as unknown;
    return isDatasetReleaseState(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function writeDatasetReleaseState(site: SiteContext, state: DatasetReleaseState): void {
  const file = datasetStateFile(site);
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(state, null, 2)}\n`);
}
