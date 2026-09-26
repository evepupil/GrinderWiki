import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import type { PublicImage, StoredImage } from '@wiki-forge/catalog';
import { projectSource } from './projection.js';

export async function generateImages(
  images: readonly StoredImage[],
  mediaDirectory: string,
  emittedDigests: Set<string>,
): Promise<PublicImage[]> {
  await mkdir(mediaDirectory, { recursive: true });
  const result: PublicImage[] = [];

  for (const image of images) {
    const bytes = Buffer.from(image.bytes);
    const digest = createHash('sha256').update(bytes).digest('hex');
    const thumbnailName = `${digest}-thumb.webp`;
    const detailName = `${digest}-detail.webp`;
    const metadata = await sharp(bytes).metadata();
    if (!metadata.width || !metadata.height) {
      throw new Error(`Image ${digest} has no readable dimensions`);
    }
    const swapsDimensions = [5, 6, 7, 8].includes(metadata.orientation ?? 1);
    const width = swapsDimensions ? metadata.height : metadata.width;
    const height = swapsDimensions ? metadata.width : metadata.height;

    if (!emittedDigests.has(digest)) {
      const thumbnail = await sharp(bytes)
        .rotate()
        .resize({ width: 160, height: 160, fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 82 })
        .toBuffer();
      const detail = await sharp(bytes)
        .rotate()
        .resize({ width: 640, height: 640, fit: 'inside', withoutEnlargement: true })
        .webp({ quality: 82 })
        .toBuffer();
      const shareImage = await sharp(bytes)
        .rotate()
        .resize({ width: 480, height: 320, fit: 'inside', withoutEnlargement: true })
        .png()
        .toBuffer();

      await Promise.all([
        writeFile(path.join(mediaDirectory, thumbnailName), thumbnail, { flag: 'wx' }),
        writeFile(path.join(mediaDirectory, detailName), detail, { flag: 'wx' }),
        writeFile(path.join(mediaDirectory, `${digest}-share.png`), shareImage, { flag: 'wx' }),
      ]);
      emittedDigests.add(digest);
    }

    result.push(publicImage(image, digest, width, height));
  }

  return result;
}

function publicImage(
  image: StoredImage,
  digest: string,
  width: number,
  height: number,
): PublicImage {
  return {
    url: `/media/${digest}-detail.webp`,
    thumbnailUrl: `/media/${digest}-thumb.webp`,
    width,
    height,
    alt: image.alt,
    source: projectSource(image.source),
  };
}
