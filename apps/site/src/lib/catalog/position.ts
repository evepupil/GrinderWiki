import type { I18n } from "@/lib/i18n/translator";
import { paramOf } from "@/lib/site/model";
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

/** 位置在这两个比例之间算中等；和刻度上圆点的位置一致，一样大的款各算一半。 */
const LOW_END = 0.4;
const HIGH_END = 0.6;

/**
 * 同类：站点包 position.peers 指定的选项参数取值相同的产品（磨豆机是电动、手摇分开比）；
 * 这项没有值时和全部比。peers 是句子里区分同类叫法用的值，和全部比时是 none。
 */
function peerGroup(i18n: I18n, product: Product, population: readonly Product[]) {
  const key = i18n.site.display.position.peers;
  const value = enumValue(product, key);
  if (value !== undefined && paramOf(i18n.site, key).options.includes(value)) {
    return { peers: population.filter((other) => enumValue(other, key) === value), id: value };
  }
  return { peers: population, id: "none" };
}

export interface PositionSummary {
  /** 在同类里的位置，0 最小、1 最大，画刻度用。 */
  fraction: number;
  /** 一句话，例如「Heavier than 85% of electric grinders」。 */
  text: string;
}

/** 这项数值在同类里的位置，写成一句话；同类里有数值的不够几款时不说，参数没写比较说法时也不说。 */
export function positionSummary(
  i18n: I18n,
  product: Product,
  key: string,
  population: readonly Product[],
): PositionSummary | undefined {
  const more = i18n.maybe(["params", key, "more"]);
  const less = i18n.maybe(["params", key, "less"]);
  if (more === undefined || less === undefined) return undefined;
  const { peers, id } = peerGroup(i18n, product, population);
  const position = positionOf(product, key, peers);
  if (position === undefined || position.total < i18n.site.display.position.minPeers) return undefined;
  const { larger, smaller, total } = position;
  const fraction = (larger + (total - larger - smaller) / 2) / total;
  const percent = (share: number) => i18n.number(share / 100, { style: "percent" });
  if (larger === total) return { fraction, text: i18n.t("position.every", { phrase: more, peers: id }) };
  if (smaller === total) return { fraction, text: i18n.t("position.every", { phrase: less, peers: id }) };
  if (fraction > HIGH_END) {
    return {
      fraction,
      text: i18n.t("position.share", { phrase: more, percent: percent(largerThanShare(position)), peers: id }),
    };
  }
  if (fraction < LOW_END) {
    return {
      fraction,
      text: i18n.t("position.share", { phrase: less, percent: percent(smallerThanShare(position)), peers: id }),
    };
  }
  return { fraction, text: i18n.t("position.average", { peers: id }) };
}
