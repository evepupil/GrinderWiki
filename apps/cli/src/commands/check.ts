import path from "node:path";
import {
  formatIssue,
  InputError,
  looksAnnotated,
  parseInputFile,
  publicationIssues,
  type BrandImageInput,
  type InputFile,
  type ProductInput,
  type StoredProduct,
} from "@wiki-forge/catalog";
import { inspectLogoShape, readAndInspectBrandImage, readAndInspectImages } from "@wiki-forge/storage";
import { errorMessage, readJsonFile, type SiteContext } from "../site-config.js";

// 只检查、不写主库：苦工交资料前自己跑，主会话入库前也先跑一遍。
// 产品文件和品牌标志图会真的打开每张图片；够不上网站要求的地方只提醒，不算出错。

export interface CheckedFile {
  readonly file: string;
  readonly parsed: InputFile | null;
  readonly problems: readonly string[];
  readonly reminders: readonly string[];
  readonly summary: string;
}

/** 方形小图标至少要这么大，小圆标才不糊。 */
const MIN_ICON_SIZE = 96;
/** 横版标志裁掉空白后宽至少是高的这么多倍；更方的应该填到图标。 */
const MIN_LOGO_RATIO = 1.5;

function describe(parsed: InputFile): string {
  switch (parsed.kind) {
    case "product":
      return `产品 ${parsed.product.slug}：${String(Object.keys(parsed.product.facts).length)} 个参数，${String(parsed.product.images.length)} 张图`;
    case "brands":
      return `品牌清单：${String(parsed.list.brands.length)} 个品牌`;
    case "models":
      return `型号清单：${parsed.list.brand} ${String(parsed.list.models.length)} 款`;
    case "logos":
      return `品牌标志：${String(parsed.list.logos.length)} 个品牌`;
  }
}

interface BrandImageTarget {
  readonly label: string;
  readonly path: string;
  readonly logo: BrandImageInput | null;
  readonly icon: BrandImageInput | null;
}

/**
 * 打开每张品牌标志图：打不开算出错。横版标志太方、底色不透明，图标不是正方形或太小，都只提醒。
 */
async function checkBrandImages(
  targets: readonly BrandImageTarget[],
  baseDirectory: string,
): Promise<{ problems: string[]; reminders: string[] }> {
  const problems: string[] = [];
  const reminders: string[] = [];
  for (const target of targets) {
    if (target.logo !== null) {
      try {
        const logo = await readAndInspectBrandImage(target.logo, baseDirectory);
        const shape = await inspectLogoShape(logo);
        const size = `${String(shape.width)}×${String(shape.height)}`;
        if (shape.width < shape.height * MIN_LOGO_RATIO) {
          reminders.push(`${target.label}：横版标志接近方形（裁掉空白后 ${size}），方形的标志应填到图标`);
        }
        if (shape.opaque) {
          reminders.push(`${target.label}：横版标志没有透明底，网页上会露出一块底色，尽量找透明底或矢量版`);
        }
      } catch (error) {
        problems.push(`${target.path}.logo：${errorMessage(error)}`);
      }
    }
    if (target.icon !== null) {
      try {
        const icon = await readAndInspectBrandImage(target.icon, baseDirectory);
        const vector = icon.mimeType === "image/svg+xml";
        if (Math.abs(icon.width - icon.height) > Math.max(icon.width, icon.height) * 0.1) {
          reminders.push(`${target.label}：图标不是正方形（${String(icon.width)}×${String(icon.height)}）`);
        } else if (!vector && Math.min(icon.width, icon.height) < MIN_ICON_SIZE) {
          reminders.push(
            `${target.label}：图标太小（${String(icon.width)}×${String(icon.height)}），至少 ${String(MIN_ICON_SIZE)} 像素`,
          );
        }
      } catch (error) {
        problems.push(`${target.path}.icon：${errorMessage(error)}`);
      }
    }
  }
  return { problems, reminders };
}

/** 引用只抄来源网页的原话；英文原话里夹着中文或全角括号，多半是收集时加的批注。 */
function annotationReminders(product: ProductInput): string[] {
  return Object.entries(product.facts).flatMap(([key, fact]) =>
    fact.sources
      .filter((source) => looksAnnotated(source.excerpt))
      .map((source) => `${key}：引用「${source.excerpt}」像是夹了批注，引用只抄来源网页的原话`),
  );
}

async function checkParsed(site: SiteContext, parsed: InputFile, baseDirectory: string) {
  switch (parsed.kind) {
    case "product": {
      try {
        const images = await readAndInspectImages(parsed.product.images, baseDirectory);
        const stored: StoredProduct = { ...parsed.product, images };
        return {
          problems: [],
          reminders: [
            ...publicationIssues(stored, site.category, site.site.defaultLocale),
            ...annotationReminders(parsed.product),
          ],
        };
      } catch (error) {
        return { problems: [`images：${errorMessage(error)}`], reminders: [] };
      }
    }
    case "brands":
      return checkBrandImages(
        parsed.list.brands.map((brand, index) => ({ ...brand, label: brand.name, path: `brands.${String(index)}` })),
        baseDirectory,
      );
    case "logos":
      return checkBrandImages(
        parsed.list.logos.map((entry, index) => ({ ...entry, label: entry.brand, path: `logos.${String(index)}` })),
        baseDirectory,
      );
    case "models":
      return { problems: [], reminders: [] };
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
  const { problems, reminders } = await checkParsed(site, parsed, path.dirname(file));
  return { file, parsed, problems, reminders, summary: describe(parsed) };
}

export function formatCheckedFile(result: CheckedFile, root: string): string {
  const name = path.relative(root, result.file) || result.file;
  if (result.problems.length > 0) {
    return [`不合格  ${name}`, ...result.problems.map((problem) => `  - ${problem}`)].join("\n");
  }
  const lines = [`合格    ${name}（${result.summary}）`];
  if (result.reminders.length > 0) {
    const heading = result.parsed?.kind === "product" ? "  还不能上网站：" : "  提醒：";
    lines.push(heading, ...result.reminders.map((reminder) => `  - ${reminder}`));
  }
  return lines.join("\n");
}
