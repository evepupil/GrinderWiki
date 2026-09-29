import { enumValue, numericSpan } from "./specs";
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

/** 同类至少要有这么多款有这项数值，才说位置；太少时百分比没有意义。 */
export const MIN_PEERS = 5;
/** 位置在这两个比例之间算中等；和刻度上圆点的位置一致，一样大的款各算一半。 */
const LOW_END = 0.4;
const HIGH_END = 0.6;

/** 同类：同一种磨豆机（电动、手摇）；类型不明时和全部比。 */
function peerGroup(product: Product, population: readonly Product[]) {
  const type = enumValue(product, "grinder_type");
  if (type === "electric" || type === "manual") {
    const noun = type === "electric" ? "electric grinder" : "hand grinder";
    return { peers: population.filter((other) => enumValue(other, "grinder_type") === type), noun };
  }
  return { peers: population, noun: "grinder" };
}

export interface PositionSummary {
  /** 在同类里的位置，0 最小、1 最大，画刻度用。 */
  fraction: number;
  /** 一句话，例如「Heavier than 85% of electric grinders」。 */
  text: string;
}

/** 这项数值在同类里的位置，写成一句话；同类里有数值的不够 MIN_PEERS 款时不说。 */
export function positionSummary(
  product: Product,
  key: string,
  phrases: { more: string; less: string },
  population: readonly Product[],
): PositionSummary | undefined {
  const { peers, noun } = peerGroup(product, population);
  const position = positionOf(product, key, peers);
  if (position === undefined || position.total < MIN_PEERS) return undefined;
  const { larger, smaller, total } = position;
  const fraction = (larger + (total - larger - smaller) / 2) / total;
  if (larger === total) return { fraction, text: `${phrases.more} every other ${noun}` };
  if (smaller === total) return { fraction, text: `${phrases.less} every other ${noun}` };
  if (fraction > HIGH_END) return { fraction, text: `${phrases.more} ${largerThanShare(position)}% of ${noun}s` };
  if (fraction < LOW_END) return { fraction, text: `${phrases.less} ${smallerThanShare(position)}% of ${noun}s` };
  return { fraction, text: `About average for ${noun}s` };
}
