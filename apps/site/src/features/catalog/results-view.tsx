"use client";

import { ChevronDown, X } from "lucide-react";
import type { ReactNode } from "react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SORT_OPTIONS, type SortId } from "@/lib/catalog/sort";
import type { Product } from "@/lib/catalog/types";

export interface ResultChip {
  id: string;
  label: string;
  onRemove: () => void;
  /** 去掉这个条件后有几款，空结果时用来提示（功能 1.8）。 */
  countWithout: number;
}

interface ResultsViewProps {
  title: string;
  results: readonly Product[];
  sort: SortId;
  onSortChange: (sort: SortId) => void;
  chips: readonly ResultChip[];
  onClearAll: () => void;
  renderCard: (product: Product, options: { priority: boolean }) => ReactNode;
}

/** 选了分类、搜索或筛选之后的结果网格（功能 7.1、7.10、7.11、1.8）。 */
export function ResultsView({ title, results, sort, onSortChange, chips, onClearAll, renderCard }: ResultsViewProps) {
  const sortLabel = SORT_OPTIONS.find((option) => option.id === sort)?.label ?? "Newest";
  return (
    <section className="mx-auto max-w-[1168px] px-5 pt-6 pb-16 md:px-6 md:pt-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-xl font-semibold tracking-[-0.01em] md:text-[22px]">{title}</h1>
        {results.length > 1 ? (
          <DropdownMenu>
            <DropdownMenuTrigger className="flex h-9 items-center gap-1.5 rounded-full border border-input bg-card px-4 text-sm font-medium transition hover:border-foreground data-[state=open]:border-foreground">
              <span className="text-muted-foreground">Sort:</span> {sortLabel}
              <ChevronDown className="size-4" strokeWidth={2.25} aria-hidden="true" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" sideOffset={8} className="min-w-48 rounded-2xl p-2 shadow-float">
              <DropdownMenuRadioGroup
                value={sort}
                onValueChange={(value) => onSortChange(SORT_OPTIONS.find((o) => o.id === value)?.id ?? "newest")}
              >
                {SORT_OPTIONS.map((option) => (
                  <DropdownMenuRadioItem key={option.id} value={option.id} className="rounded-lg py-2 text-sm">
                    {option.label}
                  </DropdownMenuRadioItem>
                ))}
              </DropdownMenuRadioGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </div>

      {chips.length > 0 ? (
        <ul className="mt-4 flex flex-wrap items-center gap-2" aria-label="Applied filters">
          {chips.map((chip) => (
            <li key={chip.id}>
              <button
                type="button"
                onClick={chip.onRemove}
                aria-label={`Remove ${chip.label}`}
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
              Clear all
            </button>
          </li>
        </ul>
      ) : null}

      {results.length > 0 ? (
        <div className="mt-6 grid grid-cols-2 gap-x-4 gap-y-9 sm:grid-cols-3 md:gap-x-5 lg:grid-cols-4 xl:grid-cols-5">
          {results.map((product, index) => (
            <div key={product.slug}>{renderCard(product, { priority: index < 5 })}</div>
          ))}
        </div>
      ) : (
        <EmptyResults chips={chips} onClearAll={onClearAll} />
      )}
    </section>
  );
}

function EmptyResults({ chips, onClearAll }: { chips: readonly ResultChip[]; onClearAll: () => void }) {
  const helpful = chips.filter((chip) => chip.countWithout > 0);
  return (
    <div className="mx-auto mt-16 max-w-md text-center">
      <p className="text-lg font-semibold">No grinders match all of these</p>
      {helpful.length > 0 ? (
        <>
          <p className="mt-2 text-muted-foreground">Remove one to see more:</p>
          <ul className="mt-5 flex flex-wrap justify-center gap-2">
            {helpful.map((chip) => (
              <li key={chip.id}>
                <button
                  type="button"
                  onClick={chip.onRemove}
                  className="flex h-9 items-center gap-2 rounded-full border border-input bg-card px-4 text-sm font-medium transition hover:border-foreground"
                >
                  {chip.label}
                  <span className="text-muted-foreground tabular-nums">{chip.countWithout}</span>
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <button type="button" onClick={onClearAll} className="mt-4 text-sm font-semibold underline underline-offset-2">
          Clear all
        </button>
      )}
    </div>
  );
}
