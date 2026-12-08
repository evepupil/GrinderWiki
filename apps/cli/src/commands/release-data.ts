import { rmSync } from "node:fs";
import path from "node:path";
import {
  buildDatasetPackage,
  buildDatasetReleaseNotes,
  buildDatasetReleaseTitle,
  formatByteSize,
  nextDateTag,
  validateReleaseTag,
  writeDatasetStaging,
} from "@wiki-forge/build";
import {
  createGithubRelease,
  ensureGhAuthenticated,
  listReleaseTags,
  runGhCommand,
  type GhRunner,
} from "../github-release.js";
import { readDatasetReleaseState, writeDatasetReleaseState } from "../release-state.js";
import type { SiteContext } from "../site-config.js";

// 将构建产物里的数据集与 AI 索引文件打包并发布到 GitHub Release：
// 读取 apps/site/out 下的 5 个文件，打成 zip 压缩包并生成 SHA-256 校验清单，连同平铺单文件一起上传；
// 每次发布把内容指纹记在本机 artifacts/deploy/<站点>/dataset-release.json，内容没变默认跳过。

export interface ReleaseDataOptions {
  /** true：只校验文件、算指纹和打印发版计划，不真调 gh 创建 Release，也不写本机指纹记录。 */
  readonly dryRun: boolean;
  /** 手动指定 GitHub Release 标签；不传时按当天日期生成（同天重发自动加序号后缀）。 */
  readonly tag: string | undefined;
  /** true：即使数据集内容指纹未变也强制发版。 */
  readonly force: boolean;
}

export interface ReleaseDataDeps {
  readonly gh: GhRunner;
  readonly now: () => Date;
}

export type DatasetReleaseOutcome =
  | {
      readonly status: "published";
      readonly tag: string;
      readonly url: string;
      readonly contentHash: string;
      readonly productCount: number;
      readonly brandCount: number;
    }
  | {
      readonly status: "skipped";
      readonly tag: string;
      readonly contentHash: string;
      readonly reason: string;
    }
  | {
      readonly status: "dry-run";
      readonly tag: string;
      readonly wouldSkip: boolean;
      readonly contentHash: string;
      readonly notes: readonly string[];
      readonly releaseNotes: string;
      readonly assetNames: readonly string[];
    };

type Log = (line: string) => void;

const DEFAULT_DEPS: ReleaseDataDeps = {
  gh: runGhCommand,
  now: () => new Date(),
};

function requireSetting<T>(value: T | null | undefined, message: string): T {
  if (value === null || value === undefined) throw new Error(message);
  return value;
}

function stagingDirectoryFor(site: SiteContext): string {
  return path.join(site.projectRoot, "artifacts", "deploy", site.siteId, "dataset-staging");
}

async function resolveTagForDryRun(
  site: SiteContext,
  githubRepo: string,
  manualTag: string | undefined,
  deps: ReleaseDataDeps,
  notes: string[],
): Promise<string> {
  let existingTags: string[] = [];
  try {
    existingTags = await listReleaseTags(deps.gh, site.projectRoot, githubRepo);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    notes.push(`预演未查询远端已有标签，暂按本地规则计算标签（${reason}）`);
    return manualTag ?? nextDateTag([], deps.now());
  }
  if (manualTag !== undefined) {
    if (existingTags.includes(manualTag)) {
      notes.push(`警告：远端仓库 ${githubRepo} 已存在标签 ${manualTag}，正式发布时将会拦住`);
    }
    return manualTag;
  }
  return nextDateTag(existingTags, deps.now());
}

async function resolveTagForPublish(
  site: SiteContext,
  githubRepo: string,
  manualTag: string | undefined,
  deps: ReleaseDataDeps,
): Promise<string> {
  await ensureGhAuthenticated(deps.gh, site.projectRoot);
  const existingTags = await listReleaseTags(deps.gh, site.projectRoot, githubRepo);
  if (manualTag !== undefined) {
    if (existingTags.includes(manualTag)) {
      throw new Error(
        `GitHub Release 标签 ${manualTag} 在 ${githubRepo} 已存在：请换一个标签，或不传 --tag 让命令自动顺延序号`,
      );
    }
    return manualTag;
  }
  return nextDateTag(existingTags, deps.now());
}

export async function runReleaseData(
  site: SiteContext,
  options: ReleaseDataOptions,
  log: Log,
  deps: ReleaseDataDeps = DEFAULT_DEPS,
): Promise<DatasetReleaseOutcome> {
  const githubRepo = requireSetting(
    site.site.githubRepo,
    "site.json 还没写 githubRepo（格式：用户名/仓库名），不能发布数据集",
  );
  const origin = requireSetting(site.site.origin, "site.json 还没写正式域名 origin，发布数据集前要先定下来");
  const manualTag = options.tag === undefined ? undefined : validateReleaseTag(options.tag);

  const pkg = buildDatasetPackage(site.siteOutDirectory, site.siteId, site.site.name);
  const shortHash = pkg.contentHash.slice(0, 12);
  const previous = readDatasetReleaseState(site);
  const unchanged = previous !== null && previous.githubRepo === githubRepo && previous.contentHash === pkg.contentHash;

  if (unchanged && !options.force) {
    const reason = `数据集内容未变（指纹 ${shortHash}，上次版本 ${previous.tag}），跳过重复发布（加 --force 可强制发版）`;
    if (options.dryRun) {
      log(`[预演] ${reason}`);
      return {
        status: "dry-run",
        tag: previous.tag,
        wouldSkip: true,
        contentHash: pkg.contentHash,
        notes: [reason],
        releaseNotes: "",
        assetNames: [],
      };
    }
    log(reason);
    return { status: "skipped", tag: previous.tag, contentHash: pkg.contentHash, reason };
  }

  const dryRunNotes: string[] = [];
  const tag = options.dryRun
    ? await resolveTagForDryRun(site, githubRepo, manualTag, deps, dryRunNotes)
    : await resolveTagForPublish(site, githubRepo, manualTag, deps);

  const title = buildDatasetReleaseTitle(site.site.name, tag);
  const releaseNotes = buildDatasetReleaseNotes({
    siteName: site.site.name,
    origin,
    githubRepo,
    stats: pkg.stats,
    assets: pkg.assets,
  });

  if (options.dryRun) {
    log(
      [
        `[预演] 目标仓库：${githubRepo}`,
        `[预演] 计划标签：${tag}`,
        `[预演] 发版标题：${title}`,
        `[预演] 内容指纹：${shortHash}（${String(pkg.stats.productCount)} 款产品、${String(pkg.stats.brandCount)} 个品牌）`,
        "[预演] 计划上传文件：",
        ...pkg.assets.map(
          (asset) => `  - ${asset.name} (${formatByteSize(asset.bytes)}, sha256:${asset.sha256.slice(0, 12)})`,
        ),
        ...dryRunNotes.map((note) => `[预演] 提示：${note}`),
        "[预演] Release 说明预览：",
        releaseNotes.trimEnd(),
      ].join("\n"),
    );
    return {
      status: "dry-run",
      tag,
      wouldSkip: false,
      contentHash: pkg.contentHash,
      notes: dryRunNotes,
      releaseNotes,
      assetNames: pkg.assets.map((asset) => asset.name),
    };
  }

  const stagingDir = stagingDirectoryFor(site);
  let created: { readonly tag: string; readonly url: string };
  try {
    const assetFiles = writeDatasetStaging(pkg, stagingDir);
    log(`发布数据集到 GitHub Release：${githubRepo} ${tag}（${String(pkg.assets.length)} 个文件）…`);
    created = await createGithubRelease(deps.gh, site.projectRoot, {
      githubRepo,
      tag,
      title,
      notes: releaseNotes,
      assetFiles,
    });
  } finally {
    rmSync(stagingDir, { recursive: true, force: true });
  }

  writeDatasetReleaseState(site, {
    githubRepo,
    tag: created.tag,
    url: created.url,
    contentHash: pkg.contentHash,
    publishedAt: deps.now().toISOString(),
    productCount: pkg.stats.productCount,
    brandCount: pkg.stats.brandCount,
  });

  return {
    status: "published",
    tag: created.tag,
    url: created.url,
    contentHash: pkg.contentHash,
    productCount: pkg.stats.productCount,
    brandCount: pkg.stats.brandCount,
  };
}
