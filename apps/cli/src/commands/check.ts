import path from "node:path";
import {
  formatIssue,
  InputError,
  parseInputFile,
  publicationIssues,
  type InputFile,
  type StoredProduct,
} from "@wiki-forge/catalog";
import { readAndInspectImages } from "@wiki-forge/storage";
import { errorMessage, readJsonFile, type SiteContext } from "../site-config.js";

// 只检查、不写主库：苦工交资料前自己跑，主会话入库前也先跑一遍。
// 产品文件还会真的打开每张图片，并提醒哪些地方还够不上网站的要求（不算出错）。

export interface CheckedFile {
  readonly file: string;
  readonly parsed: InputFile | null;
  readonly problems: readonly string[];
  readonly reminders: readonly string[];
  readonly summary: string;
}

function describe(parsed: InputFile): string {
  switch (parsed.kind) {
    case "product":
      return `产品 ${parsed.product.slug}：${String(Object.keys(parsed.product.facts).length)} 个参数，${String(parsed.product.images.length)} 张图`;
    case "brands":
      return `品牌清单：${String(parsed.list.brands.length)} 个品牌`;
    case "models":
      return `型号清单：${parsed.list.brand} ${String(parsed.list.models.length)} 款`;
  }
}

export async function checkFile(site: SiteContext, file: string): Promise<CheckedFile> {
  let parsed: InputFile;
  try {
    parsed = parseInputFile(readJsonFile(file), site.category);
  } catch (error) {
    const problems = error instanceof InputError ? error.issues.map(formatIssue) : [errorMessage(error)];
    return { file, parsed: null, problems, reminders: [], summary: "" };
  }
  if (parsed.kind !== "product") return { file, parsed, problems: [], reminders: [], summary: describe(parsed) };

  try {
    const images = await readAndInspectImages(parsed.product.images, path.dirname(file));
    const stored: StoredProduct = { ...parsed.product, images };
    return {
      file,
      parsed,
      problems: [],
      reminders: publicationIssues(stored, site.category),
      summary: describe(parsed),
    };
  } catch (error) {
    return { file, parsed, problems: [`images：${errorMessage(error)}`], reminders: [], summary: describe(parsed) };
  }
}

export function formatCheckedFile(result: CheckedFile, root: string): string {
  const name = path.relative(root, result.file) || result.file;
  if (result.problems.length > 0) {
    return [`不合格  ${name}`, ...result.problems.map((problem) => `  - ${problem}`)].join("\n");
  }
  const lines = [`合格    ${name}（${result.summary}）`];
  if (result.reminders.length > 0) {
    lines.push("  还不能上网站：", ...result.reminders.map((reminder) => `  - ${reminder}`));
  }
  return lines.join("\n");
}
