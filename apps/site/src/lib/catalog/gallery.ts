import type { I18n } from "@/lib/i18n/translator";
import type { Product } from "./types";

// 产品页的图片组（功能 6.2）：库里有几张放几张，第一张是主图，多张可以左右切。

export type ProductImage = NonNullable<Product["image"]>;

/** 这款产品页上要放的图；老数据里只有主图时就是一张，没有图时为空。 */
export function productImages(product: Pick<Product, "image" | "gallery">): ProductImage[] {
  if (product.gallery.length > 0) return [...product.gallery];
  return product.image === null ? [] : [product.image];
}

/** 翻页：最后一张再往后回到第一张，第一张再往前到最后一张。 */
export function stepIndex(index: number, delta: number, count: number): number {
  if (count <= 0) return 0;
  return (((index + delta) % count) + count) % count;
}

/**
 * 图片的替代文字：默认语言用图片自带的英文说明；其他语言不逐张翻说明，用产品名加一句译好的话，
 * 多张图时带上第几张。
 */
export function photoAlt(i18n: I18n, image: ProductImage, name: string, index: number, total: number): string {
  if (i18n.isDefaultLocale) return image.alt;
  return total === 1
    ? i18n.t("product.imageAlt", { name })
    : i18n.t("product.photoAlt", { name, number: index + 1, total });
}
