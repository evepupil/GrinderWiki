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

const dateFormat = new Intl.DateTimeFormat("en-US", {
  year: "numeric",
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

/** 核查日期，例如 Sep 26, 2026。 */
export function formatCheckedDate(isoDate: string): string {
  return dateFormat.format(new Date(`${isoDate}T00:00:00Z`));
}

const KIND_LABELS: Record<Source["kind"], string | null> = {
  official: null,
  retailer: "Retailer",
  press: "Press",
};

/** 来源下面那行小字：站点名、非官方来源的类别、核查日期，例如「seattlecoffeegear.com · Retailer · Checked Sep 26, 2026」。 */
export function sourceMeta(source: Source): string {
  return [sourceHost(source.url), KIND_LABELS[source.kind], `Checked ${formatCheckedDate(source.retrievedAt)}`]
    .filter((part) => part !== null)
    .join(" · ");
}
