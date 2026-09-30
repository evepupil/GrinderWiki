"use client";

import { useState } from "react";
import { CompareToggle } from "@/components/catalog/card-actions";
import { ProductTile } from "@/components/catalog/product-tile";
import { SourceMarks } from "@/components/catalog/source-marks";
import { displaySpec } from "@/lib/catalog/display";
import type { RankingEntry } from "@/lib/catalog/rankings";
import { numberSources } from "@/lib/catalog/sources";
import { productHref, productName } from "@/lib/catalog/specs";
import { factLine } from "@/lib/catalog/summary";
import { useI18n } from "@/lib/i18n/provider";
import { CompareBar, MAX_COMPARE } from "@/features/catalog/compare-bar";

/** 榜单（页面清单 4.2）：名次、产品、这一项的值（带来源角标）、其他关键参数；每行可以勾去对比。 */
export function RankingList({ entries, rankedKey }: { entries: readonly RankingEntry[]; rankedKey: string }) {
  const i18n = useI18n();
  const [compare, setCompare] = useState<string[]>([]);
  // 另外几项关键参数：排的是哪项就不再重复写哪项（功能 4.2）。
  const facts = i18n.site.display.rankings.facts.filter((id) => id !== rankedKey);
  const toggle = (slug: string) =>
    setCompare((current) =>
      current.includes(slug)
        ? current.filter((s) => s !== slug)
        : current.length >= MAX_COMPARE
          ? current
          : [...current, slug],
    );

  return (
    <>
      <ol className="mt-8 divide-y divide-border border-y border-border">
        {entries.map(({ rank, product }) => {
          const value = displaySpec(i18n, rankedKey, product.specs[rankedKey]);
          const marks = numberSources(product, [rankedKey]);
          const selected = compare.includes(product.slug);
          const valueBlock = value ? (
            <>
              <span className="font-semibold tabular-nums">{value.text}</span>
              {value.metric ? <span className="text-muted-foreground tabular-nums"> ({value.metric})</span> : null}
              <SourceMarks marks={marks.marksFor(rankedKey)} sources={marks.sources} />
            </>
          ) : null;
          return (
            <li key={product.slug} className="flex items-center gap-4 py-4 md:gap-6">
              <span className="w-7 shrink-0 text-center text-xl font-semibold tabular-nums md:w-10 md:text-2xl">
                {rank}
              </span>
              <ProductTile
                image={product.image}
                fit="contain"
                alt=""
                sizes="80px"
                className="size-16 shrink-0 rounded-xl md:size-20"
              />
              <div className="min-w-0 flex-1">
                <a href={productHref(i18n, product)} className="font-semibold hover:underline">
                  {productName(product)}
                </a>
                <p className="truncate text-sm text-muted-foreground">
                  {factLine(i18n, product, facts, "rankingFacts", "short")}
                </p>
                <p className="mt-1 text-base md:hidden">{valueBlock}</p>
              </div>
              <p className="hidden shrink-0 text-right text-lg md:block">{valueBlock}</p>
              <CompareToggle
                name={productName(product)}
                selected={selected}
                disabled={!selected && compare.length >= MAX_COMPARE}
                onToggle={() => toggle(product.slug)}
              />
            </li>
          );
        })}
      </ol>
      <CompareBar
        items={compare.flatMap((slug) => entries.find((e) => e.product.slug === slug)?.product ?? [])}
        onRemove={toggle}
        onClear={() => setCompare([])}
      />
    </>
  );
}
