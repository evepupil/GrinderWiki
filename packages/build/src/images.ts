import { join } from "node:path";
import sharp from "sharp";
import type { StoredImage } from "@wiki-forge/catalog";
import type { SiteImage } from "./site-data.js";

// 网页用的产品图：统一转成 800 像素以内的 webp。
// 不透明的图（白底、灰底照片）记下左上角的底色，页面上居中放图时四周用同色补齐，看不出图片边框；
// 透明底的官方图四周常留大片空白，先裁掉，让产品撑满图片，留边交给页面统一控制。

const IMAGE_SIZE = 800;

function toHex(bytes: Buffer): string {
  return `#${[...bytes].map((value) => value.toString(16).padStart(2, "0")).join("")}`;
}

export async function writeWebImage(
  image: StoredImage,
  directory: string,
  fileName: string,
  publicPath: string,
): Promise<SiteImage> {
  const bytes = Buffer.from(image.bytes);
  const { isOpaque } = await sharp(bytes).stats();
  const background = isOpaque
    ? toHex(await sharp(bytes).removeAlpha().extract({ left: 2, top: 2, width: 1, height: 1 }).raw().toBuffer())
    : null;
  const source = isOpaque ? sharp(bytes) : sharp(await sharp(bytes).trim().toBuffer());
  const info = await source
    .resize(IMAGE_SIZE, IMAGE_SIZE, { fit: "inside", withoutEnlargement: true })
    .webp({ quality: 82 })
    .toFile(join(directory, fileName));
  return {
    src: `${publicPath}/${fileName}`,
    width: info.width,
    height: info.height,
    alt: image.alt,
    opaque: isOpaque,
    background,
  };
}
