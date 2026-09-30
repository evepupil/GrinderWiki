import type { I18n } from "@/lib/i18n/translator";
import { BRAND_FACT, matchesCondition } from "@/lib/site/model";
import { displaySpec, inlineText } from "./display";
import { positionSummary } from "./position";
import { productCheckedAt } from "./sources";
import { booleanValue, enumValue, productName } from "./specs";
import type { Product, Spec } from "./types";

// 产品页、卡片、榜单上由参数拼出来的文字：副标题、关键参数一行、卡片灰字、要点（功能 6.1、10.1）。
// 句式写在站点包的语言文件里（phrases、highlights），这里只负责把这款产品的参数填进去。

function optionKey(spec: Spec | undefined): string {
  if (spec?.kind === "enum") return spec.value;
  if (spec?.kind === "boolean") return spec.value ? "yes" : "no";
  return "none";
}

const varsCache = new WeakMap<I18n, WeakMap<Product, Record<string, string>>>();

/**
 * 句子里能用的这款产品的变量：name（完整名称）、brand、model，以及每个参数的
 * <参数>（一行写完的值，没有时为空）、<参数>_short（不带括号里的公制）、
 * <参数>_option（选项值、yes/no，没有时为 none）、has_<参数>（yes/no）。
 */
export function productVars(i18n: I18n, product: Product): Record<string, string> {
  let byProduct = varsCache.get(i18n);
  if (byProduct === undefined) {
    byProduct = new WeakMap();
    varsCache.set(i18n, byProduct);
  }
  const cached = byProduct.get(product);
  if (cached) return cached;
  const vars: Record<string, string> = { name: productName(product), brand: product.brand, model: product.model };
  for (const key of i18n.site.paramByKey.keys()) {
    const spec = product.specs[key];
    const value = displaySpec(i18n, key, spec);
    vars[key] = value === null ? "" : inlineText(value);
    vars[`${key}_short`] = value?.text ?? "";
    vars[`${key}_option`] = optionKey(spec);
    vars[`has_${key}`] = value === null ? "no" : "yes";
  }
  byProduct.set(product, vars);
  return vars;
}

/**
 * 一小段参数文字，卡片灰字、榜单灰字、关键参数一行都用它：@brand 是品牌名；参数默认写它的值
 * （inline 带括号里的公制，short 不带），语言文件 phrases.<用处>.<参数> 写了句式就按句式写。
 * 没有值时返回 undefined，这一段不写。
 */
export function factText(
  i18n: I18n,
  product: Product,
  id: string,
  context: string,
  style: "inline" | "short",
): string | undefined {
  if (id === BRAND_FACT) return product.brand;
  const value = displaySpec(i18n, id, product.specs[id]);
  if (value === null) return undefined;
  const phrase = i18n.maybe(["phrases", context, id], productVars(i18n, product));
  if (phrase !== undefined) return phrase === "" ? undefined : phrase;
  return style === "inline" ? inlineText(value) : value.text;
}

/** 几段参数文字用「 · 」连起来，没有值的段落跳过。 */
export function factLine(
  i18n: I18n,
  product: Product,
  ids: readonly string[],
  context: string,
  style: "inline" | "short",
): string {
  return ids.flatMap((id) => factText(i18n, product, id, context, style) ?? []).join(" · ");
}

/** 副标题，例如「Electric grinder with flat burrs」。 */
export function productSubtitle(i18n: I18n, product: Product): string {
  return i18n.t("phrases.subtitle", productVars(i18n, product));
}

/** 关键参数一行，例如「83 mm burrs · Stepless · 11 lb (5 kg)」。 */
export function summaryLine(i18n: I18n, product: Product): string {
  return factLine(i18n, product, i18n.site.display.summaryLine, "summary", "inline");
}

/**
 * 产品页开头的事实句（GEO：AI 回答问题时爱直接摘完整的句子）：站点包的 phrases.overview 按品类写成通顺的一两句话，
 * 模板有一句通用的兜底；句子里能用这款的全部参数变量，另加 summary（关键参数一行）。
 */
export function productOverview(i18n: I18n, product: Product): string {
  return i18n.t("phrases.overview", { ...productVars(i18n, product), summary: summaryLine(i18n, product) });
}

/** 「这款的数据在哪天、对照几个来源核对过」一句；没有来源时没有这句。 */
export function checkedSentence(i18n: I18n, product: Product): string | null {
  const date = productCheckedAt(product);
  return date === null ? null : i18n.t("product.checked", { date: i18n.date(date), count: product.sources.length });
}

export interface Highlight {
  /** 要点的编号，选项类的要点带上选项值，例如 adjustment-stepless。 */
  id: string;
  icon: string;
  title: string;
  text: string;
}

function capitalizeFirst(i18n: I18n, text: string): string {
  return text.length === 0 ? text : text[0]!.toLocaleUpperCase(i18n.locale.tag) + text.slice(1);
}

/** 几条要点：数值在同类里的位置、调节方式、称重、便携……只写有数据的（功能 10.1）。 */
export function highlightsOf(i18n: I18n, product: Product, population: readonly Product[]): Highlight[] {
  const site = i18n.site;
  const vars = productVars(i18n, product);
  const list: Highlight[] = [];
  for (const item of site.display.highlights) {
    switch (item.kind) {
      case "value": {
        if (displaySpec(i18n, item.param, product.specs[item.param]) === null) break;
        const position = item.position ? positionSummary(i18n, product, item.param, population) : undefined;
        const values = { ...vars, hasPosition: position ? "yes" : "no", position: position?.text ?? "" };
        const shape = item.iconBy ? enumValue(product, item.iconBy.param) : undefined;
        list.push({
          id: item.id,
          icon: (shape !== undefined ? item.iconBy?.icons[shape] : undefined) ?? item.icon,
          title: i18n.t(["highlights", item.id, "title"], values),
          text: i18n.t(["highlights", item.id, "text"], values),
        });
        break;
      }
      case "option": {
        const value = enumValue(product, item.param);
        const icon = value === undefined ? undefined : item.icons[value];
        if (value === undefined || icon === undefined) break;
        const detailSpec = item.detail?.for.includes(value) ? product.specs[item.detail.param] : undefined;
        const detail = item.detail ? displaySpec(i18n, item.detail.param, detailSpec)?.text : undefined;
        const values = {
          ...vars,
          hasDetail: detail === undefined ? "no" : "yes",
          detail: detail === undefined ? "" : capitalizeFirst(i18n, detail),
        };
        list.push({
          id: `${item.id}-${value}`,
          icon,
          title: i18n.t(["highlights", item.id, value, "title"], values),
          text: i18n.t(["highlights", item.id, value, "text"], values),
        });
        break;
      }
      case "flag":
        if (booleanValue(product, item.param) !== true) break;
        list.push({
          id: item.id,
          icon: item.icon,
          title: i18n.t(["highlights", item.id, "title"], vars),
          text: i18n.t(["highlights", item.id, "text"], vars),
        });
        break;
      case "scene": {
        const scene = site.display.scenes.find((candidate) => candidate.id === item.scene);
        if (scene === undefined || !matchesCondition(site, product, scene.when)) break;
        if (displaySpec(i18n, item.param, product.specs[item.param]) === null) break;
        list.push({
          id: item.id,
          icon: item.icon,
          title: i18n.t(["highlights", item.id, "title"], vars),
          text: i18n.t(["highlights", item.id, "text"], vars),
        });
        break;
      }
    }
  }
  return list;
}
