"use client";

import { Columns3, LayoutGrid, Rows3, X } from "lucide-react";
import { useState, type ReactNode } from "react";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { paramName } from "@/lib/catalog/parameters";
import type { SortId } from "@/lib/catalog/sort";
import type { Product } from "@/lib/catalog/types";
import { useI18n } from "@/lib/i18n/provider";
import { cn } from "@/lib/utils";
import { SortMenu } from "./sort-menu";
import { toolbarPill } from "./toolbar-styles";
import type { ResultsLayout } from "./use-catalog-state";

export interface ResultChip {
  id: string;
  label: string;
  onRemove: () => void;
  /** 去掉这个条件后有几款，空结果时用来提示（功能 1.8）。 */
  countWithout: number;
}

/** 一次先显示这么多款，再多的点「显示更多」（功能 7.18）。 */
export const PAGE_SIZE = 24;

interface ResultsViewProps {
  title: string;
  /** 品牌页上页面主标题是品牌名，这里降一级。 */
  headingLevel?: "h1" | "h2";
  results: readonly Product[];
  sort: SortId;
  onSortChange: (sort: SortId) => void;
  layout: ResultsLayout;
  onLayoutChange: (layout: ResultsLayout) => void;
  columns: readonly string[];
  onColumnsChange: (columns: string[]) => void;
  chips: readonly ResultChip[];
  onClearAll: () => void;
  /** 搜索词拼错时建议换成的词（功能 9.5）。 */
  corrections: readonly string[];
  onCorrect: (query: string) => void;
  renderCard: (product: Product, options: { priority: boolean }) => ReactNode;
  renderTable: (products: readonly Product[]) => ReactNode;
}

/** 选了分类、搜索或筛选之后的结果（功能 7.1、7.10、7.11、7.13、7.18、1.8）。 */
export function ResultsView(props: ResultsViewProps) {
  const { title, headingLevel = "h1", results, chips, onClearAll, corrections, onCorrect, layout } = props;
  const i18n = useI18n();
  const [limit, setLimit] = useState(PAGE_SIZE);
  const shown = results.slice(0, limit);
  const Heading = headingLevel;

  return (
    <section className="mx-auto max-w-[1168px] px-5 pt-6 pb-16 md:px-6 md:pt-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Heading className="text-xl font-semibold tracking-[-0.01em] md:text-[22px]">{title}</Heading>
        {results.length > 1 ? <Toolbar {...props} /> : null}
      </div>

      {chips.length > 0 ? (
        <ul className="mt-4 flex flex-wrap items-center gap-2" aria-label={i18n.t("catalog.appliedFilters")}>
          {chips.map((chip) => (
            <li key={chip.id}>
              <button
                type="button"
                onClick={chip.onRemove}
                aria-label={i18n.t("catalog.remove", { label: chip.label })}
                className="flex h-8 items-center gap-1.5 rounded-full border border-input bg-card pr-2.5 pl-3.5 text-sm font-medium transition hover:border-foreground"
              >
                {chip.label}
                <X className="size-3.5" strokeWidth={2.5} aria-hidden="true" />
              </button>
            </li>
          ))}
          <li>
            <button
              type="button"
              onClick={onClearAll}
              className="h-8 rounded-full px-3 text-sm font-semibold underline underline-offset-2"
            >
              {i18n.t("catalog.clearAll")}
            </button>
          </li>
        </ul>
      ) : null}

      {results.length === 0 ? (
        <EmptyResults chips={chips} onClearAll={onClearAll} corrections={corrections} onCorrect={onCorrect} />
      ) : layout === "table" ? (
        props.renderTable(shown)
      ) : (
        <div className="mt-6 grid grid-cols-2 gap-x-4 gap-y-9 sm:grid-cols-3 md:gap-x-5 lg:grid-cols-4 xl:grid-cols-5">
          {shown.map((product, index) => (
            <div key={product.slug}>{props.renderCard(product, { priority: index < 5 })}</div>
          ))}
        </div>
      )}

      {results.length > limit ? (
        <div className="mt-10 flex flex-col items-center gap-3">
          <p className="text-sm text-muted-foreground tabular-nums">
            {i18n.t("catalog.showing", { shown: limit, total: results.length })}
          </p>
          <button
            type="button"
            onClick={() => setLimit((current) => current + PAGE_SIZE)}
            className="h-12 rounded-lg bg-foreground px-6 text-base font-semibold text-background transition-opacity hover:opacity-90"
          >
            {i18n.t("catalog.showMore")}
          </button>
        </div>
      ) : null}
    </section>
  );
}

function Toolbar({ results, sort, onSortChange, layout, onLayoutChange, columns, onColumnsChange }: ResultsViewProps) {
  const i18n = useI18n();
  const available = i18n.site.display.table.columns;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <SortMenu sort={sort} onSortChange={onSortChange} products={results} />

      {layout === "table" ? (
        <DropdownMenu>
          <DropdownMenuTrigger className={toolbarPill}>
            <Columns3 className="size-4" strokeWidth={2} aria-hidden="true" />
            {i18n.t("catalog.columns")}
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" sideOffset={8} className="max-h-96 min-w-56 rounded-2xl p-2 shadow-float">
            {available.map((key) => {
              const checked = columns.includes(key);
              return (
                <DropdownMenuCheckboxItem
                  key={key}
                  checked={checked}
                  // 至少留一列，勾掉最后一列时不响应。
                  disabled={checked && columns.length === 1}
                  onCheckedChange={(next) =>
                    onColumnsChange(
                      next === true
                        ? available.filter((k) => k === key || columns.includes(k))
                        : columns.filter((k) => k !== key),
                    )
                  }
                  onSelect={(event) => event.preventDefault()}
                  className="rounded-lg py-2 text-sm"
                >
                  {paramName(i18n, key)}
                </DropdownMenuCheckboxItem>
              );
            })}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}

      <div
        role="radiogroup"
        aria-label={i18n.t("catalog.layout")}
        className="flex h-9 items-center rounded-full border border-input bg-card p-0.5"
      >
        {(
          [
            ["grid", i18n.t("catalog.cards"), LayoutGrid],
            ["table", i18n.t("catalog.table"), Rows3],
          ] as const
        ).map(([value, label, Icon]) => (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={layout === value}
            aria-label={label}
            title={label}
            onClick={() => onLayoutChange(value)}
            className={cn(
              "grid h-full w-10 place-items-center rounded-full text-muted-foreground transition-colors hover:text-foreground",
              layout === value && "bg-foreground text-background hover:text-background",
            )}
          >
            <Icon className="size-4" strokeWidth={2} aria-hidden="true" />
          </button>
        ))}
      </div>
    </div>
  );
}

const suggestionPill =
  "flex h-9 items-center gap-2 rounded-full border border-input bg-card px-4 text-sm font-medium transition hover:border-foreground";

/** 空结果（功能 1.8、9.5）：搜索词拼错时先问是不是想找哪个；否则列出去掉哪个条件后各有几款。 */
function EmptyResults({
  chips,
  onClearAll,
  corrections,
  onCorrect,
}: {
  chips: readonly ResultChip[];
  onClearAll: () => void;
  corrections: readonly string[];
  onCorrect: (query: string) => void;
}) {
  const i18n = useI18n();
  const helpful = chips.filter((chip) => chip.countWithout > 0);
  return (
    <div className="mx-auto mt-16 max-w-md text-center">
      <p className="text-lg font-semibold">
        {i18n.t(corrections.length > 0 ? "catalog.didYouMean" : "catalog.noMatches")}
      </p>
      {corrections.length > 0 ? (
        <>
          <ul className="mt-5 flex flex-wrap justify-center gap-2">
            {corrections.map((word) => (
              <li key={word}>
                <button type="button" onClick={() => onCorrect(word)} className={suggestionPill}>
                  {word}
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : helpful.length > 0 ? (
        <>
          <p className="mt-2 text-muted-foreground">{i18n.t("catalog.removeOne")}</p>
          <ul className="mt-5 flex flex-wrap justify-center gap-2">
            {helpful.map((chip) => (
              <li key={chip.id}>
                <button type="button" onClick={chip.onRemove} className={suggestionPill}>
                  {chip.label}
                  <span className="text-muted-foreground tabular-nums">{chip.countWithout}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <button type="button" onClick={onClearAll} className="mt-4 text-sm font-semibold underline underline-offset-2">
          {i18n.t("catalog.clearAll")}
        </button>
      )}
    </div>
  );
}
