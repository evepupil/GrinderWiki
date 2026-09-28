import { numericSpan } from "./specs";
import type { Product } from "./types";

/**
 * 某项数值在全站同类产品里的位置（功能 10.1）：比多少款大、比多少款小。
 * 只和有这项数值的产品比；区间值取中点。
 */
export interface Position {
  larger: number;
  smaller: number;
  total: number;
}

export function positionOf(product: Product, key: string, population: readonly Product[]): Position | undefined {
  const own = numericSpan(product, key);
  if (own === undefined) return undefined;
  const middle = (own.min + own.max) / 2;
  let larger = 0;
  let smaller = 0;
  let total = 0;
  for (const other of population) {
    if (other.slug === product.slug) continue;
    const span = numericSpan(other, key);
    if (span === undefined) continue;
    total += 1;
    const value = (span.min + span.max) / 2;
    if (middle > value) larger += 1;
    else if (middle < value) smaller += 1;
  }
  return total === 0 ? undefined : { larger, smaller, total };
}

/** 比同类中多大比例的产品大，四舍五入到整数百分比。 */
export function largerThanShare(position: Position): number {
  return Math.round((position.larger / position.total) * 100);
}

export function smallerThanShare(position: Position): number {
  return Math.round((position.smaller / position.total) * 100);
}
