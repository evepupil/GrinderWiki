import type { I18n } from "@/lib/i18n/translator";
import type { ParamDef } from "@/lib/site/model";
import { categoryTitle } from "./categories";
import { booleanValue, enumValue, numericSpan } from "./specs";
import type { Product } from "./types";

// 术语（功能 11.3、11.4）：每个参数一页，写是什么、怎么看；常见范围由数据算出。
// 这里是知识类说明，只讲参数本身，不评价具体产品。名称和说明在语言文件的 params 里：
// term 是术语页上的全称（没写就用参数名），guide 是「怎么看」的一两段话。

export interface GlossaryTerm {
  key: string;
  slug: string;
  name: string;
  summary: string;
  guide: readonly string[];
  def: ParamDef;
}

const cache = new WeakMap<I18n, readonly GlossaryTerm[]>();

/** 全部术语，按这种语言的名称排序；网址片段各语言共用。 */
export function glossaryTerms(i18n: I18n): readonly GlossaryTerm[] {
  const cached = cache.get(i18n);
  if (cached) return cached;
  const terms = i18n.site.params
    .map((def) => ({
      key: def.key,
      slug: i18n.site.spec.termSlugs[def.key] ?? def.key,
      name: i18n.maybe(["params", def.key, "term"]) ?? i18n.t(["params", def.key, "name"]),
      summary: i18n.t(["params", def.key, "description"]),
      guide: i18n.paragraphs(["params", def.key, "guide"]),
      def,
    }))
    .sort((a, b) => a.name.localeCompare(b.name, i18n.locale.tag));
  cache.set(i18n, terms);
  return terms;
}

export function termBySlug(i18n: I18n, slug: string): GlossaryTerm | undefined {
  return glossaryTerms(i18n).find((term) => term.slug === slug);
}

export function termForKey(i18n: I18n, key: string): GlossaryTerm | undefined {
  return glossaryTerms(i18n).find((term) => term.key === key);
}

export function termHref(i18n: I18n, term: Pick<GlossaryTerm, "slug">): string {
  return i18n.path(`/glossary/${term.slug}/`);
}

/** 数值参数的分布：全部取值的最小、最大、中位数，以及中间一半落在哪（功能 9.3）。 */
export interface NumericStats {
  count: number;
  min: number;
  max: number;
  median: number;
  low: number;
  high: number;
}

function quantile(sorted: readonly number[], q: number): number {
  const position = (sorted.length - 1) * q;
  const lower = Math.floor(position);
  const upper = Math.ceil(position);
  return sorted[lower]! + (sorted[upper]! - sorted[lower]!) * (position - lower);
}

export function numericStats(products: readonly Product[], key: string): NumericStats | null {
  const values = products
    .flatMap((product) => {
      const span = numericSpan(product, key);
      return span === undefined ? [] : [(span.min + span.max) / 2];
    })
    .sort((a, b) => a - b);
  if (values.length === 0) return null;
  return {
    count: values.length,
    min: values[0]!,
    max: values[values.length - 1]!,
    median: quantile(values, 0.5),
    low: quantile(values, 0.25),
    high: quantile(values, 0.75),
  };
}

/** 选项和是非参数的分布：每个值有几款，从多到少排。 */
export function optionShares(products: readonly Product[], key: string): { value: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const product of products) {
    const option = enumValue(product, key);
    const flag = booleanValue(product, key);
    const value = option ?? (flag === undefined ? undefined : flag ? "yes" : "no");
    if (value !== undefined) counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
}

/** 术语页底部「按这个参数看产品」的入口（功能 9.4、12.10），来自站点包的 glossary.links。 */
export function browseLinksFor(i18n: I18n, key: string): { href: string; label: string }[] {
  const home = i18n.path("/");
  return (i18n.site.display.glossary.links[key] ?? []).map((link) =>
    "scene" in link
      ? { href: `${home}?c=${link.scene}`, label: categoryTitle(i18n, link.scene) }
      : { href: `${home}?sort=${link.sort}`, label: i18n.t(["glossaryLinks", link.label]) },
  );
}
