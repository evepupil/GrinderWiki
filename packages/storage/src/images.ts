import { createHash } from 'node:crypto';
import { readFile, realpath, stat } from 'node:fs/promises';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import sharp from 'sharp';
import type { Metadata } from 'sharp';
import type { ImageInput, StoredImage } from '@wiki-forge/catalog';

const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
const MAX_IMAGE_PIXELS = 40_000_000;

function pathIsWithin(baseDirectory: string, filePath: string): boolean {
  const relativePath = relative(baseDirectory, filePath);
  return (
    relativePath === '' ||
    (!isAbsolute(relativePath) && relativePath !== '..' && !relativePath.startsWith(`..${sep}`))
  );
}

function detectMimeType(metadata: Metadata): StoredImage['mimeType'] {
  if (metadata.mediaType === 'image/jpeg') return 'image/jpeg';
  if (metadata.mediaType === 'image/png') return 'image/png';
  if (metadata.mediaType === 'image/webp') return 'image/webp';
  if (metadata.mediaType === 'image/avif') return 'image/avif';
  if (metadata.format === 'heif' && metadata.compression === 'av1') return 'image/avif';
  throw new Error('Image must be a decodable JPEG, PNG, WebP, or AVIF file');
}

export async function readAndInspectImages(
  images: readonly ImageInput[],
  imageBaseDirectory: string,
): Promise<StoredImage[]> {
  if (images.length === 0) return [];

  let baseDirectory: string | undefined;
  const storedImages: StoredImage[] = [];
  let totalPixels = 0;

  for (const image of images) {
    let filePath: string;
    if (isAbsolute(image.path)) {
      filePath = resolve(image.path);
    } else {
      baseDirectory ??= await realpath(imageBaseDirectory);
      filePath = resolve(baseDirectory, image.path);
      if (!pathIsWithin(baseDirectory, filePath)) {
        throw new Error(`Image path escapes imageBaseDirectory: ${image.path}`);
      }
    }

    const fileStats = await stat(filePath);
    if (!fileStats.isFile()) {
      throw new Error(`Image path must refer to a regular file: ${image.path}`);
    }
    if (fileStats.size > MAX_IMAGE_BYTES) {
      throw new Error(`Image exceeds the 20 MiB limit: ${image.path}`);
    }

    const bytes = await readFile(filePath);
    if (bytes.byteLength > MAX_IMAGE_BYTES) {
      throw new Error(`Image exceeds the 20 MiB limit: ${image.path}`);
    }
    const input = { failOn: 'error' as const, limitInputPixels: MAX_IMAGE_PIXELS, animated: true };
    const metadata = await sharp(bytes, input).metadata();
    const mimeType = detectMimeType(metadata);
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
      throw new Error(`Image has invalid dimensions: ${image.path}`);
    }
    totalPixels += pixels;
    if (totalPixels > MAX_IMAGE_PIXELS) {
      throw new Error('Product images exceed the 40 million total pixel limit');
    }

    await sharp(bytes, input).raw().toBuffer();

    storedImages.push({
      bytes,
      mimeType,
      sha256: createHash('sha256').update(bytes).digest('hex'),
      width,
      height,
      alt: image.alt,
      source: image.source,
    });
  }

  return storedImages;
}
