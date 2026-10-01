import type { StoredProduct } from "@wiki-forge/catalog";

// 藏起不上网站的产品图：苦工收来的第 2 到 6 张图里常有带文字的宣传图、场景照、别的型号的图，
// 主会话拼成总览图逐张看过后，把不要的记在站点包的 images.json 里，导出时跳过它们。
// 主库里的图原样留着，以后想放出来删掉这一条就行。图用内容校验值（sha256）的前几位认，不用序号：
// 以后某款重新入库、图的顺序变了，藏的还是原来那几张。

/** 型号标识 → 要藏的图的校验值前缀（至少 8 位十六进制）。 */
export type ImageHideList = Readonly<Record<string, readonly string[]>>;

export const MIN_HIDE_PREFIX = 8;

export interface HideResult {
  readonly products: StoredProduct[];
  /** 实际藏起了几张。 */
  readonly hidden: number;
  /** 对不上的条目：型号不在主库里、前缀太短、对不上图或对上多张。不影响导出，只提醒。 */
  readonly problems: string[];
}

export function hideImages(products: readonly StoredProduct[], hide: ImageHideList): HideResult {
  const problems: string[] = [];
  const known = new Set(products.map((product) => product.slug));
  for (const slug of Object.keys(hide)) {
    if (!known.has(slug)) problems.push(`${slug}：主库里没有这款，images.json 里这一条用不上`);
  }
  let hidden = 0;
  const result = products.map((product) => {
    const prefixes = hide[product.slug];
    if (prefixes === undefined || prefixes.length === 0) return product;
    const drop = new Set<number>();
    for (const prefix of prefixes) {
      const text = prefix.toLowerCase();
      if (text.length < MIN_HIDE_PREFIX || !/^[0-9a-f]+$/.test(text)) {
        problems.push(`${product.slug}：「${prefix}」不是至少 ${String(MIN_HIDE_PREFIX)} 位的十六进制校验值`);
        continue;
      }
      const matches = product.images.flatMap((image, index) => (image.sha256.startsWith(text) ? [index] : []));
      const [only] = matches;
      if (matches.length !== 1 || only === undefined) {
        problems.push(
          `${product.slug}：「${prefix}」${matches.length === 0 ? "对不上这款的任何一张图（可能已经换了图）" : "对上了多张图"}`,
        );
        continue;
      }
      drop.add(only);
    }
    hidden += drop.size;
    return drop.size === 0 ? product : { ...product, images: product.images.filter((_, index) => !drop.has(index)) };
  });
  return { products: result, hidden, problems };
}
