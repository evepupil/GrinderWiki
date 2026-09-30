import type { I18n } from "@/lib/i18n/translator";
import { paramOf, type SiteModel } from "@/lib/site/model";
import { numericSpan } from "./specs";
import type { Product } from "./types";

// 同类之最标签（功能 10.2）：某项参数在传入的这批产品里独占第一才标，并列不标。
// 页面上一律传全站在售的产品，所以标签的意思是「全站第一」。
// 看哪几项、先后顺序来自站点包的 superlatives，哪个方向算第一看参数的 better。

/** 返回「产品标识 → 参数」；一款最多一个标签，按站点包里的顺序先到先得。 */
export function computeSuperlatives(site: SiteModel, products: readonly Product[]): Map<string, string> {
  const badges = new Map<string, string>();
  for (const key of site.display.superlatives) {
    const direction = paramOf(site, key).better === "lower" ? "min" : "max";
    const scored = products.flatMap((product) => {
      const span = numericSpan(product, key);
      if (span === undefined) return [];
      return [{ product, value: direction === "max" ? span.max : span.min }];
    });
    if (scored.length < 2) continue;
    const best =
      direction === "max" ? Math.max(...scored.map((s) => s.value)) : Math.min(...scored.map((s) => s.value));
    const winners = scored.filter((s) => s.value === best);
    const winner = winners[0];
    if (winners.length === 1 && winner !== undefined && !badges.has(winner.product.slug)) {
      badges.set(winner.product.slug, key);
    }
  }
  return badges;
}

/** 标签上的字，例如 Lightest。 */
export function superlativeLabel(i18n: I18n, key: string): string {
  return i18n.t(["superlatives", key, "label"]);
}
