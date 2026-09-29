import { numericSpan } from "./specs";
import type { Product } from "./types";

// 同类之最标签（功能 10.2）：某项参数在传入的这批产品里独占第一才标，并列不标。
// 页面上一律传全站在售的产品，所以标签的意思是「全站第一」。
export interface SuperlativeRule {
  key: string;
  direction: "max" | "min";
  label: string;
}

export const SUPERLATIVE_RULES: readonly SuperlativeRule[] = [
  { key: "burr_diameter", direction: "max", label: "Largest burrs" },
  { key: "weight", direction: "min", label: "Lightest" },
  { key: "capacity", direction: "max", label: "Biggest hopper" },
  { key: "grind_speed", direction: "max", label: "Fastest grind" },
];

/** 返回「产品标识 → 标签」；一款最多一个标签，按规则顺序先到先得。 */
export function computeSuperlatives(products: readonly Product[]): Map<string, string> {
  const badges = new Map<string, string>();
  for (const rule of SUPERLATIVE_RULES) {
    const scored = products.flatMap((product) => {
      const span = numericSpan(product, rule.key);
      if (span === undefined) return [];
      return [{ product, value: rule.direction === "max" ? span.max : span.min }];
    });
    if (scored.length < 2) continue;
    const best =
      rule.direction === "max" ? Math.max(...scored.map((s) => s.value)) : Math.min(...scored.map((s) => s.value));
    const winners = scored.filter((s) => s.value === best);
    const winner = winners[0];
    if (winners.length === 1 && winner !== undefined && !badges.has(winner.product.slug)) {
      badges.set(winner.product.slug, rule.label);
    }
  }
  return badges;
}
