import { join } from "node:path";
import sharp from "sharp";
import type { StoredBrandImage } from "@wiki-forge/catalog";

// 品牌标志图转成网页用的图片。矢量标志先按高分辨率画成位图，再裁掉四周透明空白；
// 方形小图标缩到固定大小。顺带判断标志本身是深色还是浅色：浅色的（给深色页头用的白标）
// 网页上要配深色底块才看得见。

export interface SiteBrandMark {
  readonly src: string;
  readonly width: number;
  readonly height: number;
  /** 标志本身的颜色深浅：light 要配深色底块。 */
  readonly tone: "dark" | "light";
}

/** 横版标志最大 600×150，方形图标 256×256，都按网页两倍清晰度准备。 */
const LOGO_BOX = { width: 600, height: 150 };
const ICON_SIZE = 256;
/** 不透明像素的平均亮度高于这个值，算浅色标志。 */
const LIGHT_THRESHOLD = 0.8;

/** 只看不透明的像素算平均亮度（0～1）；整张透明时按深色算。 */
export function markTone(rgba: Uint8Array | Buffer): "dark" | "light" {
  let sum = 0;
  let count = 0;
  for (let index = 0; index + 3 < rgba.length; index += 4) {
    if ((rgba[index + 3] ?? 0) <= 128) continue;
    sum += 0.2126 * (rgba[index] ?? 0) + 0.7152 * (rgba[index + 1] ?? 0) + 0.0722 * (rgba[index + 2] ?? 0);
    count += 1;
  }
  return count > 0 && sum / count / 255 > LIGHT_THRESHOLD ? "light" : "dark";
}

export async function writeBrandMark(
  image: StoredBrandImage,
  role: "logo" | "icon",
  directory: string,
  fileName: string,
  publicPath: string,
): Promise<SiteBrandMark> {
  const bytes = Buffer.from(image.bytes);
  const vector = image.mimeType === "image/svg+xml";
  const base = sharp(bytes, vector ? { density: 300 } : {}).ensureAlpha();
  const shaped =
    role === "logo"
      ? sharp(await base.trim().png().toBuffer()).resize(LOGO_BOX.width, LOGO_BOX.height, {
          fit: "inside",
          withoutEnlargement: !vector,
        })
      : base.resize(ICON_SIZE, ICON_SIZE, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } });
  const png = await shaped.png().toBuffer();
  const { data } = await sharp(png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const info = await sharp(png).webp({ lossless: true }).toFile(join(directory, fileName));
  return { src: `${publicPath}/${fileName}`, width: info.width, height: info.height, tone: markTone(data) };
}
