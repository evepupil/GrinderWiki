import { displayInline } from "./display";
import { parameterDef, type ParameterDef } from "./parameters";
import { booleanValue, enumValue, numericSpan, productName } from "./specs";
import type { Product } from "./types";

// 对比页的规则（功能 8.2、8.3、8.8）：哪格更优、哪行各款都一样、主要差异怎么写。

function middle(product: Product, key: string): number | undefined {
  const span = numericSpan(product, key);
  return span === undefined ? undefined : (span.min + span.max) / 2;
}

/** 数值更优的产品（可能并列）；参数没定方向、有值的不到两款、或各款都一样时不标。 */
export function bestProducts(products: readonly Product[], def: ParameterDef): Set<string> {
  if (def.better === undefined) return new Set();
  const valued = products.flatMap((p) => {
    const value = middle(p, def.key);
    return value === undefined ? [] : [{ slug: p.slug, value }];
  });
  if (valued.length < 2) return new Set();
  const values = valued.map((v) => v.value);
  const best = def.better === "higher" ? Math.max(...values) : Math.min(...values);
  if (values.every((value) => value === best)) return new Set();
  return new Set(valued.filter((v) => v.value === best).map((v) => v.slug));
}

/** 这一行各款的值是否完全一样（都缺也算一样），「只看不同项」时隐藏。 */
export function isSameAcross(products: readonly Product[], key: string): boolean {
  const serialized = products.map((p) => JSON.stringify(p.specs[key] ?? null));
  return serialized.every((value) => value === serialized[0]);
}

const def = (key: string) => parameterDef(key)!;
const inline = (product: Product, key: string) => displayInline(def(key), product.specs[key]) ?? "";

/** 两款之间数值差多少才值得写进摘要：相差 5% 以上。 */
function differsEnough(a: number, b: number): boolean {
  return Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b)) >= 0.05;
}

interface NumericLine {
  key: string;
  better: "higher" | "lower";
  /** 两款对比时的说法，例如「has larger burrs」。 */
  pairPhrase: string;
  /** 多款对比时的说法，例如「Largest burrs」。 */
  groupPhrase: string;
}

const NUMERIC_LINES: readonly NumericLine[] = [
  { key: "burr_diameter", better: "higher", pairPhrase: "has larger burrs", groupPhrase: "Largest burrs" },
  { key: "weight", better: "lower", pairPhrase: "is lighter", groupPhrase: "Lightest" },
  { key: "capacity", better: "higher", pairPhrase: "holds more beans", groupPhrase: "Biggest hopper" },
  { key: "grind_speed", better: "higher", pairPhrase: "grinds faster", groupPhrase: "Fastest grind" },
];

const ENUM_LINES: readonly { key: string; describe: (value: string) => string }[] = [
  { key: "grinder_type", describe: (v) => (v === "manual" ? "is a hand grinder" : `is ${v}`) },
  { key: "burr_shape", describe: (v) => `uses ${v} burrs` },
  { key: "adjustment", describe: (v) => `is ${v}` },
];

/** 用参数自动写出几条主要差异，例如「Niche Duo has larger burrs: 83 mm vs 63 mm.」（功能 8.8）。 */
export function summarizeDifferences(products: readonly Product[], limit = 4): string[] {
  if (products.length < 2) return [];
  const lines: string[] = [];

  for (const { key, describe } of ENUM_LINES) {
    const values = products.map((p) => enumValue(p, key));
    if (values.some((v) => v === undefined) || new Set(values).size < 2) continue;
    if (products.length === 2) {
      lines.push(
        `${productName(products[0]!)} ${describe(values[0]!)}; ${productName(products[1]!)} ${describe(values[1]!)}.`,
      );
    } else {
      const counts = new Map<string, Product[]>();
      products.forEach((p, i) => counts.set(values[i]!, [...(counts.get(values[i]!) ?? []), p]));
      const single = [...counts.entries()].find(([, owners]) => owners.length === 1);
      if (single) lines.push(`Only ${productName(single[1][0]!)} ${describe(single[0])}.`);
    }
  }

  for (const line of NUMERIC_LINES) {
    const valued = products.flatMap((p) => {
      const value = middle(p, line.key);
      return value === undefined ? [] : [{ product: p, value }];
    });
    if (valued.length < 2) continue;
    const sorted = [...valued].sort((a, b) => (line.better === "higher" ? b.value - a.value : a.value - b.value));
    const top = sorted[0]!;
    const runnerUp = sorted[1]!;
    if (!differsEnough(top.value, runnerUp.value)) continue;
    if (products.length === 2) {
      lines.push(
        `${productName(top.product)} ${line.pairPhrase}: ${inline(top.product, line.key)} vs ${inline(runnerUp.product, line.key)}.`,
      );
    } else {
      lines.push(`${line.groupPhrase}: ${productName(top.product)} (${inline(top.product, line.key)}).`);
    }
  }

  const withScale = products.filter((p) => booleanValue(p, "scale_dosing") === true);
  if (withScale.length === 1) lines.push(`Only ${productName(withScale[0]!)} has a built-in scale.`);

  return lines.slice(0, limit);
}
