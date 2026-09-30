import type { I18n } from "@/lib/i18n/translator";
import type { Product, Source } from "./types";

/** 页面上的一个来源：编号、网页和核查日期（功能 6.4、2.11）。 */
export interface NumberedSource extends Source {
  number: number;
}

/** 参数值旁边的角标：指向哪个编号，附来源原文摘录。 */
export interface CitationMark {
  number: number;
  quote: string;
}

export interface SourceNumbering {
  sources: NumberedSource[];
  marksFor: (key: string) => CitationMark[];
}

/**
 * 按参数在页面上出现的先后给来源编号，像论文脚注：先出现的来源号小，同一网页只占一个号。
 * 页面没列出的参数用到的来源排在最后，保证底部来源列表完整。
 */
export function numberSources(product: Product, displayOrder: readonly string[]): SourceNumbering {
  const numberOf = new Map<number, number>();
  const assign = (index: number) => {
    if (!numberOf.has(index)) numberOf.set(index, numberOf.size + 1);
  };
  const keys = [...displayOrder, ...Object.keys(product.citations).filter((key) => !displayOrder.includes(key))];
  for (const key of keys) for (const citation of product.citations[key] ?? []) assign(citation.source);

  const sources = [...numberOf.entries()]
    .sort((a, b) => a[1] - b[1])
    .flatMap(([index, number]) => {
      const source = product.sources[index];
      return source ? [{ ...source, number }] : [];
    });

  return {
    sources,
    marksFor: (key) =>
      (product.citations[key] ?? []).flatMap((citation) => {
        const number = numberOf.get(citation.source);
        return number === undefined ? [] : [{ number, quote: citation.quote }];
      }),
  };
}

/** 来源网页的站点名，列表里显示，例如 baratza.com。 */
export function sourceHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

/**
 * 来源下面那行小字：站点名、非官方来源的类别、核查日期，
 * 例如「seattlecoffeegear.com · Retailer · Checked Sep 26, 2026」。
 */
export function sourceMeta(i18n: I18n, source: Source): string {
  return [
    sourceHost(source.url),
    source.kind === "official" ? null : i18n.t(["sources", source.kind]),
    i18n.t("sources.checked", { date: i18n.date(source.retrievedAt) }),
  ]
    .filter((part) => part !== null)
    .join(" · ");
}

/** 一款产品的数据最近核对的日期（YYYY-MM-DD）：各个来源的抓取日期里最新的那个；没有来源时为空。 */
export function productCheckedAt(product: Pick<Product, "sources">): string | null {
  let latest: string | null = null;
  for (const source of product.sources) if (latest === null || source.retrievedAt > latest) latest = source.retrievedAt;
  return latest;
}
