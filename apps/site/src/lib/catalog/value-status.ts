import { matchesCondition, type SiteModel } from "@/lib/site/model";
import type { Product } from "./types";

// 没有值的参数在页面上怎么写（功能 6.5）：
// - 厂家没公布：官方资料里没写这一项，写「未公开」；
// - 来源说法不一：几个来源给的值对不上，先不显示，写「来源说法不一」；
// - 不适用：这款产品用不上这个参数（例如手摇磨没有电机），产品页不显示这一行，对比页和列表里写「不适用」。
// 有值的不走这里。

export type ValueState = "value" | "notPublished" | "disputed" | "notApplicable";

export function valueState(site: SiteModel, product: Product, key: string): ValueState {
  if (product.specs[key] !== undefined) return "value";
  const def = site.paramByKey.get(key);
  if (def?.inapplicableWhen.some((condition) => matchesCondition(site, product, condition))) return "notApplicable";
  return product.disputed.includes(key) ? "disputed" : "notPublished";
}

/**
 * 画「没有值」的格子用：已经算出没有可显示的文字（例如多选参数是空列表）时，状态还是「有值」，按「未公开」写。
 */
export function missingState(state: ValueState): Exclude<ValueState, "value"> {
  return state === "value" ? "notPublished" : state;
}

/** 这一组参数里处于某个状态的键，按传入的顺序。给 JSON 和纯文字版列「厂家没公布了哪些」用。 */
export function keysInState(
  site: SiteModel,
  product: Product,
  keys: readonly string[],
  state: Exclude<ValueState, "value">,
): string[] {
  return keys.filter((key) => valueState(site, product, key) === state);
}
