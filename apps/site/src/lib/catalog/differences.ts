import type { I18n } from "@/lib/i18n/translator";
import { paramOf, type SiteModel } from "@/lib/site/model";
import { displayInline } from "./display";
import { booleanValue, enumValue, numericSpan, productName } from "./specs";
import type { Product } from "./types";

// 对比页的规则（功能 8.2、8.3、8.8）：哪格更优、哪行各款都一样、主要差异怎么写。
// 哪些参数参与主要差异由站点包 differences 决定，句式在语言文件的 differences 里。

function middle(product: Product, key: string): number | undefined {
  const span = numericSpan(product, key);
  return span === undefined ? undefined : (span.min + span.max) / 2;
}

/** 数值更优的产品（可能并列）；参数没定方向、有值的不到两款、或各款都一样时不标。 */
export function bestProducts(site: SiteModel, products: readonly Product[], key: string): Set<string> {
  const better = paramOf(site, key).better;
  if (better === undefined) return new Set();
  const valued = products.flatMap((p) => {
    const value = middle(p, key);
    return value === undefined ? [] : [{ slug: p.slug, value }];
  });
  if (valued.length < 2) return new Set();
  const values = valued.map((v) => v.value);
  const best = better === "higher" ? Math.max(...values) : Math.min(...values);
  if (values.every((value) => value === best)) return new Set();
  return new Set(valued.filter((v) => v.value === best).map((v) => v.slug));
}

/** 这一行各款的值是否完全一样（都缺也算一样），「只看不同项」时隐藏。 */
export function isSameAcross(products: readonly Product[], key: string): boolean {
  const serialized = products.map((p) => JSON.stringify(p.specs[key] ?? null));
  return serialized.every((value) => value === serialized[0]);
}

/** 两款之间数值差多少才值得写进摘要：相差 5% 以上。 */
function differsEnough(a: number, b: number): boolean {
  return Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b)) >= 0.05;
}

/** 用参数自动写出几条主要差异，例如「Niche Duo has larger burrs: 83 mm vs 63 mm.」（功能 8.8）。 */
export function summarizeDifferences(i18n: I18n, products: readonly Product[], limit = 4): string[] {
  if (products.length < 2) return [];
  const config = i18n.site.display.differences;
  const inline = (product: Product, key: string) => displayInline(i18n, key, product.specs[key]) ?? "";
  const lines: string[] = [];

  for (const key of config.options) {
    const values = products.map((p) => enumValue(p, key));
    if (values.some((v) => v === undefined) || new Set(values).size < 2) continue;
    const phrase = (value: string) => i18n.t(["differences", "options", key], { value });
    if (products.length === 2) {
      lines.push(
        i18n.t("compare.optionPair", {
          name: productName(products[0]!),
          phrase: phrase(values[0]!),
          other: productName(products[1]!),
          otherPhrase: phrase(values[1]!),
        }),
      );
    } else {
      const owners = new Map<string, Product[]>();
      products.forEach((p, i) => owners.set(values[i]!, [...(owners.get(values[i]!) ?? []), p]));
      const single = [...owners.entries()].find(([, list]) => list.length === 1);
      if (single)
        lines.push(i18n.t("compare.optionOnly", { name: productName(single[1][0]!), phrase: phrase(single[0]) }));
    }
  }

  for (const key of config.numbers) {
    const better = paramOf(i18n.site, key).better;
    if (better === undefined) continue;
    const valued = products.flatMap((p) => {
      const value = middle(p, key);
      return value === undefined ? [] : [{ product: p, value }];
    });
    if (valued.length < 2) continue;
    const sorted = [...valued].sort((a, b) => (better === "higher" ? b.value - a.value : a.value - b.value));
    const top = sorted[0]!;
    const runnerUp = sorted[1]!;
    if (!differsEnough(top.value, runnerUp.value)) continue;
    const values = { name: productName(top.product), value: inline(top.product, key) };
    lines.push(
      products.length === 2
        ? i18n.t(["differences", "numbers", key, "pair"], { ...values, other: inline(runnerUp.product, key) })
        : i18n.t(["differences", "numbers", key, "group"], values),
    );
  }

  for (const key of config.flags) {
    const owners = products.filter((p) => booleanValue(p, key) === true);
    if (owners.length === 1) lines.push(i18n.t(["differences", "flags", key], { name: productName(owners[0]!) }));
  }

  return lines.slice(0, limit);
}
