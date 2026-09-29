import { createHash } from "node:crypto";
import { readFile, realpath, stat } from "node:fs/promises";
import { isAbsolute, relative, resolve, sep } from "node:path";
import sharp from "sharp";
import type { Metadata } from "sharp";
import type { BrandImageInput, ImageInput, StoredBrandImage, StoredImage } from "@wiki-forge/catalog";

// 读图并检查：真的能解码、尺寸合理、不超过大小上限。产品图只收常见位图；
// 品牌标志常是矢量图（SVG），也收，导出网站时再转成普通图片。

const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
const MAX_IMAGE_PIXELS = 40_000_000;

function pathIsWithin(baseDirectory: string, filePath: string): boolean {
  const relativePath = relative(baseDirectory, filePath);
  return (
    relativePath === "" || (!isAbsolute(relativePath) && relativePath !== ".." && !relativePath.startsWith(`..${sep}`))
  );
}

function detectMimeType(metadata: Metadata, allowSvg: boolean): StoredBrandImage["mimeType"] {
  if (metadata.mediaType === "image/jpeg") return "image/jpeg";
  if (metadata.mediaType === "image/png") return "image/png";
  if (metadata.mediaType === "image/webp") return "image/webp";
  if (metadata.mediaType === "image/avif") return "image/avif";
  if (metadata.format === "heif" && metadata.compression === "av1") return "image/avif";
  if (allowSvg && metadata.format === "svg") return "image/svg+xml";
  throw new Error(
    allowSvg
      ? "Image must be a decodable JPEG, PNG, WebP, AVIF, or SVG file"
      : "Image must be a decodable JPEG, PNG, WebP, or AVIF file",
  );
}

interface InspectedImage {
  readonly bytes: Buffer;
  readonly mimeType: StoredBrandImage["mimeType"];
  readonly sha256: string;
  readonly width: number;
  readonly height: number;
  readonly pixels: number;
}

async function resolveImagePath(path: string, baseDirectory: string): Promise<string> {
  if (isAbsolute(path)) return resolve(path);
  const base = await realpath(baseDirectory);
  const filePath = resolve(base, path);
  if (!pathIsWithin(base, filePath)) throw new Error(`Image path escapes imageBaseDirectory: ${path}`);
  return filePath;
}

async function inspectImageFile(path: string, baseDirectory: string, allowSvg: boolean): Promise<InspectedImage> {
  const filePath = await resolveImagePath(path, baseDirectory);
  const fileStats = await stat(filePath);
  if (!fileStats.isFile()) throw new Error(`Image path must refer to a regular file: ${path}`);
  if (fileStats.size > MAX_IMAGE_BYTES) throw new Error(`Image exceeds the 20 MiB limit: ${path}`);

  const bytes = await readFile(filePath);
  if (bytes.byteLength > MAX_IMAGE_BYTES) throw new Error(`Image exceeds the 20 MiB limit: ${path}`);
  const input = { failOn: "error" as const, limitInputPixels: MAX_IMAGE_PIXELS, animated: true };
  const metadata = await sharp(bytes, input).metadata();
  const mimeType = detectMimeType(metadata, allowSvg);
  const width = metadata.width;
  const height = metadata.height;
  const pages = metadata.pages ?? 1;
  const pageHeight = metadata.pageHeight ?? height;
  const pixels = width * pageHeight * pages;

  if (
    !Number.isSafeInteger(width) ||
    !Number.isSafeInteger(height) ||
    width <= 0 ||
    height <= 0 ||
    !Number.isSafeInteger(pages) ||
    pages <= 0 ||
    !Number.isSafeInteger(pixels) ||
    pixels <= 0
  ) {
    throw new Error(`Image has invalid dimensions: ${path}`);
  }

  await sharp(bytes, input).raw().toBuffer();
  return { bytes, mimeType, sha256: createHash("sha256").update(bytes).digest("hex"), width, height, pixels };
}

export async function readAndInspectImages(
  images: readonly ImageInput[],
  imageBaseDirectory: string,
): Promise<StoredImage[]> {
  const storedImages: StoredImage[] = [];
  let totalPixels = 0;

  for (const image of images) {
    const inspected = await inspectImageFile(image.path, imageBaseDirectory, false);
    totalPixels += inspected.pixels;
    if (totalPixels > MAX_IMAGE_PIXELS) {
      throw new Error("Product images exceed the 40 million total pixel limit");
    }
    storedImages.push({
      bytes: inspected.bytes,
      mimeType: inspected.mimeType as StoredImage["mimeType"],
      sha256: inspected.sha256,
      width: inspected.width,
      height: inspected.height,
      alt: image.alt,
      source: image.source,
    });
  }

  return storedImages;
}

/** 读一张品牌标志图；矢量图也收。 */
export async function readAndInspectBrandImage(
  image: BrandImageInput,
  imageBaseDirectory: string,
): Promise<StoredBrandImage> {
  const inspected = await inspectImageFile(image.path, imageBaseDirectory, true);
  return {
    bytes: inspected.bytes,
    mimeType: inspected.mimeType,
    sha256: inspected.sha256,
    width: inspected.width,
    height: inspected.height,
    source: image.source,
  };
}

export interface LogoShape {
  /** 裁掉四周空白（同色边或透明边）后的宽高。 */
  readonly width: number;
  readonly height: number;
  /** 整张图没有一点透明：网页上会露出一块底色。 */
  readonly opaque: boolean;
}

/** 横版标志裁掉空白后是什么形状、有没有透明底，检查时用来提醒填错位置或底色不干净的标志。 */
export async function inspectLogoShape(image: StoredBrandImage): Promise<LogoShape> {
  const bytes = Buffer.from(image.bytes);
  const input = image.mimeType === "image/svg+xml" ? { density: 72 } : {};
  const { isOpaque } = await sharp(bytes, input).stats();
  try {
    const { info } = await sharp(bytes, input).trim().toBuffer({ resolveWithObject: true });
    return { width: info.width, height: info.height, opaque: isOpaque };
  } catch {
    // 整张同一个颜色时没有可裁的边，按原尺寸算。
    return { width: image.width, height: image.height, opaque: isOpaque };
  }
}
