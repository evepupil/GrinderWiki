import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createZipArchive } from "./zip.js";

// 数据集打包与发版说明：从网站构建产物（apps/site/out）收集 5 个公网数据与 AI 索引文件，
// 算内容哈希指纹（幂等防重发）、打成压缩包、写 SHA-256 校验清单、算日期标签和英文发版说明。
// 这里不调 gh，不写状态文件，全部纯逻辑或只读产物目录，方便单独测试。

export const CHECKSUM_MANIFEST_NAME = "SHA256SUMS.txt";

export interface DatasetSourceSpec {
  /** 相对于 apps/site/out 的路径（正斜杠）。 */
  readonly sourcePath: string;
  /** 上传到 GitHub Release 和打进压缩包里的文件名。 */
  readonly assetName: string;
  /** 写进英文 Release 说明的简短描述。 */
  readonly description: string;
}

export interface DatasetSourceFile {
  readonly sourcePath: string;
  readonly assetName: string;
  readonly description: string;
  readonly content: Buffer;
  readonly sha256: string;
}

export interface DatasetStats {
  readonly productCount: number;
  readonly brandCount: number;
  readonly updated: string | null;
}

export interface DatasetAsset {
  readonly name: string;
  readonly description: string;
  readonly content: Buffer;
  readonly bytes: number;
  readonly sha256: string;
}

export interface DatasetPackage {
  readonly siteId: string;
  readonly archiveName: string;
  readonly contentHash: string;
  readonly stats: DatasetStats;
  readonly assets: readonly DatasetAsset[];
}

export interface ReleaseNotesInput {
  readonly siteName: string;
  readonly origin: string;
  readonly githubRepo: string;
  readonly stats: DatasetStats;
  readonly assets: readonly Pick<DatasetAsset, "name" | "description" | "bytes">[];
}

const RELEASE_TAG_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._/-]{0,127}$/;

function compareCodePoints(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

export function sha256Hex(content: Uint8Array): string {
  return createHash("sha256").update(content).digest("hex");
}

export function datasetArchiveName(siteId: string): string {
  return `${siteId}-dataset.zip`;
}

/** 网站构建后要随 GitHub Release 发布的 5 个数据与 AI 索引文件。 */
export function datasetSourceSpecs(siteId: string): readonly DatasetSourceSpec[] {
  return [
    {
      sourcePath: `data/${siteId}.csv`,
      assetName: `${siteId}.csv`,
      description: "All product specifications (UTF-8 CSV with BOM)",
    },
    {
      sourcePath: `data/${siteId}-sources.csv`,
      assetName: `${siteId}-sources.csv`,
      description: "Per-specification source URLs and check dates (UTF-8 CSV with BOM)",
    },
    {
      sourcePath: `data/${siteId}.json`,
      assetName: `${siteId}.json`,
      description: "Complete product catalog and parameter schema (JSON)",
    },
    {
      sourcePath: "llms.txt",
      assetName: "llms.txt",
      description: "Concise AI catalog index (llmstxt.org format)",
    },
    {
      sourcePath: "llms-full.txt",
      assetName: "llms-full.txt",
      description: "Full plain-text product specifications for LLMs",
    },
  ];
}

function parseDatasetStats(jsonBuffer: Buffer, siteId: string, expectedSiteName?: string): DatasetStats {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonBuffer.toString("utf8")) as unknown;
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`构建产物 data/${siteId}.json 不是合法的 JSON：${reason}`, { cause: error });
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new Error(`构建产物 data/${siteId}.json 格式不对：最外层必须是对象`);
  }
  const record = parsed as Record<string, unknown>;
  if (expectedSiteName !== undefined && typeof record["site"] === "string" && record["site"] !== expectedSiteName) {
    throw new Error(
      `构建产物 data/${siteId}.json 属于「${record["site"]}」，与当前站点「${expectedSiteName}」不一致，请重新导出并构建`,
    );
  }
  const rawProducts = record["products"];
  if (!Array.isArray(rawProducts)) {
    throw new Error(`构建产物 data/${siteId}.json 缺少 products 数组`);
  }
  const products: readonly unknown[] = rawProducts;
  const brands = new Set<string>();
  for (const item of products) {
    if (typeof item === "object" && item !== null && !Array.isArray(item)) {
      const rawBrand = (item as Record<string, unknown>)["brand"];
      if (typeof rawBrand === "string") {
        const brand = rawBrand.trim();
        if (brand.length > 0) brands.add(brand);
      }
    }
  }
  const updated = typeof record["updated"] === "string" && record["updated"].length > 0 ? record["updated"] : null;
  return { productCount: products.length, brandCount: brands.size, updated };
}

function checkLlmsHeader(llmsBuffer: Buffer, expectedSiteName: string): void {
  const firstLine =
    llmsBuffer
      .toString("utf8")
      .split(/\r?\n/, 1)[0]
      ?.replace(/^\uFEFF/, "") ?? "";
  if (firstLine !== `# ${expectedSiteName}`) {
    throw new Error(
      `构建产物 llms.txt 开头是「${firstLine}」，与当前站点「${expectedSiteName}」不一致，请先重新构建该站点`,
    );
  }
}

/** 从构建产物目录读出 5 个数据文件并核对完整性；缺文件或属于别的站点时直接报错。 */
export function readDatasetSources(
  outDirectory: string,
  siteId: string,
  expectedSiteName?: string,
): { readonly files: readonly DatasetSourceFile[]; readonly stats: DatasetStats } {
  if (!existsSync(outDirectory)) {
    throw new Error(`构建产物目录不存在：${outDirectory}（请先运行 pnpm wiki deploy --site ${siteId} --dry-run 生成）`);
  }
  const specs = datasetSourceSpecs(siteId);
  const missing = specs.filter((spec) => !existsSync(path.join(outDirectory, ...spec.sourcePath.split("/"))));
  if (missing.length > 0) {
    const names = missing.map((spec) => spec.sourcePath).join("、");
    throw new Error(
      `构建产物里缺少数据集文件（${names}）：请确认 site.json 已配置正式域名 origin，并先运行 pnpm wiki deploy --site ${siteId} --dry-run 构建`,
    );
  }

  const files = specs.map((spec): DatasetSourceFile => {
    const fullPath = path.join(outDirectory, ...spec.sourcePath.split("/"));
    const content = readFileSync(fullPath);
    if (content.byteLength === 0) {
      throw new Error(`构建产物里的数据集文件是空的：${spec.sourcePath}`);
    }
    return { ...spec, content, sha256: sha256Hex(content) };
  });

  const jsonFile = files.find((file) => file.assetName === `${siteId}.json`);
  const llmsFile = files.find((file) => file.assetName === "llms.txt");
  if (jsonFile === undefined || llmsFile === undefined) {
    throw new Error("内部错误：缺少核心数据集文件");
  }
  const stats = parseDatasetStats(jsonFile.content, siteId, expectedSiteName);
  if (expectedSiteName !== undefined) checkLlmsHeader(llmsFile.content, expectedSiteName);
  return { files, stats };
}

/** 对 5 个源文件的名称、字节数和 SHA-256 算整体内容指纹，用于幂等跳过未变化的数据集。 */
export function computeDatasetFingerprint(
  files: readonly Pick<DatasetSourceFile, "assetName" | "content" | "sha256">[],
): string {
  const hasher = createHash("sha256");
  const sorted = [...files].sort((a, b) => compareCodePoints(a.assetName, b.assetName));
  for (const file of sorted) {
    hasher.update(`${file.assetName}\0${String(file.content.byteLength)}\0${file.sha256}\n`);
  }
  return hasher.digest("hex");
}

/** 标准 sha256sum 清单格式：<64位十六进制哈希>  <文件名>（按文件名排序）。 */
export function formatSha256Sums(assets: readonly Pick<DatasetAsset, "name" | "sha256">[]): string {
  const lines = [...assets]
    .sort((a, b) => compareCodePoints(a.name, b.name))
    .map((asset) => `${asset.sha256}  ${asset.name}`);
  return `${lines.join("\n")}\n`;
}

/** 整理本次发布的全部产物：5 个平铺单文件 + 全量 zip 压缩包 + SHA-256 校验清单。 */
export function buildDatasetPackage(outDirectory: string, siteId: string, expectedSiteName?: string): DatasetPackage {
  const { files, stats } = readDatasetSources(outDirectory, siteId, expectedSiteName);
  const contentHash = computeDatasetFingerprint(files);
  const archiveName = datasetArchiveName(siteId);
  const archiveBytes = createZipArchive(files.map((file) => ({ name: file.assetName, data: file.content })));

  const archiveAsset: DatasetAsset = {
    name: archiveName,
    description: "Archive containing all 5 dataset and AI index files",
    content: archiveBytes,
    bytes: archiveBytes.byteLength,
    sha256: sha256Hex(archiveBytes),
  };

  const flatAssets: DatasetAsset[] = files.map((file) => ({
    name: file.assetName,
    description: file.description,
    content: file.content,
    bytes: file.content.byteLength,
    sha256: file.sha256,
  }));

  const checksumContent = Buffer.from(formatSha256Sums([archiveAsset, ...flatAssets]), "utf8");
  const checksumAsset: DatasetAsset = {
    name: CHECKSUM_MANIFEST_NAME,
    description: "SHA-256 checksums for the archive and individual files",
    content: checksumContent,
    bytes: checksumContent.byteLength,
    sha256: sha256Hex(checksumContent),
  };

  return {
    siteId,
    archiveName,
    contentHash,
    stats,
    assets: [archiveAsset, checksumAsset, ...flatAssets],
  };
}

/** 把整理好的全部产物写进临时暂存目录，返回供 gh 上传的绝对路径列表。 */
export function writeDatasetStaging(pkg: DatasetPackage, stagingDirectory: string): string[] {
  rmSync(stagingDirectory, { recursive: true, force: true });
  mkdirSync(stagingDirectory, { recursive: true });
  return pkg.assets.map((asset) => {
    const filePath = path.join(stagingDirectory, asset.name);
    writeFileSync(filePath, asset.content);
    return filePath;
  });
}

/** 校验用户手动传入的 --tag：禁止空白、路径穿越和异常控制字符。 */
export function validateReleaseTag(tag: string): string {
  if (
    !RELEASE_TAG_PATTERN.test(tag) ||
    tag.includes("..") ||
    tag.includes("//") ||
    tag.endsWith("/") ||
    tag.endsWith(".lock")
  ) {
    throw new Error(
      `版本标签「${tag}」不合法：请用字母、数字、点、连字符或斜杠，不含空格，例如 data-2026.12.08 或 v1.0.0`,
    );
  }
  return tag;
}

/** 默认日期标签前缀：data-YYYY.MM.DD（按本机日历日期）。 */
export function formatDateTag(date: Date): string {
  const year = String(date.getFullYear()).padStart(4, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `data-${year}.${month}.${day}`;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** 当天首次发布用 data-YYYY.MM.DD，同一天再次发布自动顺延序号后缀（-2、-3…）。 */
export function nextDateTag(existingTags: readonly string[], date: Date): string {
  const base = formatDateTag(date);
  const pattern = new RegExp(`^${escapeRegExp(base)}(?:-(\\d+))?$`);
  let maxSequence = 0;
  for (const tag of existingTags) {
    const match = pattern.exec(tag);
    if (match === null) continue;
    const sequence = match[1] === undefined ? 1 : Number(match[1]);
    if (sequence > maxSequence) maxSequence = sequence;
  }
  return maxSequence === 0 ? base : `${base}-${String(maxSequence + 1)}`;
}

export function formatByteSize(bytes: number): string {
  if (bytes < 1024) return `${String(bytes)} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function buildDatasetReleaseTitle(siteName: string, tag: string): string {
  return `${siteName} Dataset (${tag})`;
}

/** 简洁英文 Release 说明：涵盖收录统计、最新核查日期、/data/ 页面回链、直链提示和文件清单。 */
export function buildDatasetReleaseNotes(input: ReleaseNotesInput): string {
  const cleanOrigin = input.origin.replace(/\/+$/, "");
  const productWord = input.stats.productCount === 1 ? "product" : "products";
  const brandWord = input.stats.brandCount === 1 ? "brand" : "brands";
  const lines = [
    `Public dataset and AI index snapshot for **${input.siteName}**.`,
    "",
    `- **Coverage**: ${String(input.stats.productCount)} ${productWord} across ${String(input.stats.brandCount)} ${brandWord}`,
    ...(input.stats.updated === null ? [] : [`- **Latest source check**: ${input.stats.updated}`]),
    `- **Dataset page**: ${cleanOrigin}/data/`,
    `- **Stable latest download**: \`https://github.com/${input.githubRepo}/releases/latest/download/<filename>\``,
    "",
    "## Files",
    "",
    "| File | Description | Size |",
    "|---|---|---:|",
    ...input.assets.map((asset) => `| \`${asset.name}\` | ${asset.description} | ${formatByteSize(asset.bytes)} |`),
  ];
  return `${lines.join("\n")}\n`;
}
