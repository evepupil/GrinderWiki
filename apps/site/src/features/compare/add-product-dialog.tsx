"use client";

import { Plus, Search, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { ProductTile } from "@/components/catalog/product-tile";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { formatBurr } from "@/lib/catalog/format";
import { GRINDER_TYPE_LABELS, labelOf } from "@/lib/catalog/labels";
import { matchesQuery } from "@/lib/catalog/search";
import { distance } from "@/lib/catalog/similar";
import { enumValue, numericSpan, productName } from "@/lib/catalog/specs";
import type { Product } from "@/lib/catalog/types";

interface AddGrinderDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  products: readonly Product[];
  /** 已经在对比里的型号，列表里标「Added」且不能再选。 */
  selected: readonly string[];
  /** 有参照款时，列表按和它的相近程度排。 */
  anchor: Product | undefined;
  onPick: (slug: string) => void;
}

/** 在对比页里搜一款加进来，或替换某一款（功能 8.6）。电脑上是弹窗，手机上铺满屏幕。 */
export function AddGrinderDialog({ open, onOpenChange, ...pickerProps }: AddGrinderDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="flex h-dvh max-h-dvh w-full max-w-full flex-col gap-0 overflow-hidden rounded-none p-0 sm:h-[min(80dvh,720px)] sm:max-w-[560px] sm:rounded-2xl"
      >
        {open ? <Picker {...pickerProps} onDone={() => onOpenChange(false)} /> : null}
      </DialogContent>
    </Dialog>
  );
}

type PickerProps = Omit<AddGrinderDialogProps, "open" | "onOpenChange"> & { onDone: () => void };

function Picker({ title, products, selected, anchor, onPick, onDone }: PickerProps) {
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const list = useMemo(() => {
    const matching = products.filter((p) => matchesQuery(p, query));
    return anchor
      ? matching.sort((a, b) => distance(anchor, a) - distance(anchor, b))
      : matching.sort((a, b) => productName(a).localeCompare(productName(b)));
  }, [products, query, anchor]);

  return (
    <>
      <header className="relative flex h-16 shrink-0 items-center justify-center border-b border-border px-6">
        <DialogClose asChild>
          <button
            type="button"
            aria-label="Close"
            className="absolute left-4 grid size-8 place-items-center rounded-full transition-colors hover:bg-muted"
          >
            <X className="size-4" strokeWidth={2.5} aria-hidden="true" />
          </button>
        </DialogClose>
        <DialogTitle className="text-base font-semibold">{title}</DialogTitle>
        <DialogDescription className="sr-only">Search for a grinder to put in the comparison.</DialogDescription>
      </header>
      <div className="shrink-0 px-6 pt-5 pb-3">
        <label className="flex h-12 items-center gap-3 rounded-full border border-input bg-card px-5 transition focus-within:border-foreground focus-within:ring-1 focus-within:ring-foreground">
          <Search className="size-4 shrink-0" strokeWidth={2.5} aria-hidden="true" />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search grinders"
            aria-label="Search grinders"
            className="h-full min-w-0 flex-1 bg-transparent text-sm focus-visible:outline-none [&::-webkit-search-cancel-button]:hidden"
          />
        </label>
      </div>
      <ul className="flex-1 overflow-y-auto px-3 pb-4">
        {list.map((product) => {
          const added = selected.includes(product.slug);
          const burr = numericSpan(product, "burr_diameter");
          const meta = [
            product.brand,
            labelOf(GRINDER_TYPE_LABELS, enumValue(product, "grinder_type")),
            burr ? formatBurr(burr) : undefined,
          ]
            .filter((part) => part !== undefined)
            .join(" · ");
          return (
            <li key={product.slug}>
              <button
                type="button"
                disabled={added}
                onClick={() => {
                  onPick(product.slug);
                  onDone();
                }}
                className="flex w-full items-center gap-4 rounded-xl p-3 text-left transition-colors hover:bg-muted disabled:cursor-default disabled:hover:bg-transparent"
              >
                <ProductTile
                  image={product.image}
                  fit="contain"
                  alt=""
                  sizes="56px"
                  className="size-14 shrink-0 rounded-lg"
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{productName(product)}</span>
                  <span className="block truncate text-sm text-muted-foreground">{meta}</span>
                </span>
                {added ? (
                  <span className="text-sm text-muted-foreground">Added</span>
                ) : (
                  <Plus className="size-5 shrink-0 text-muted-foreground" strokeWidth={2.25} aria-hidden="true" />
                )}
              </button>
            </li>
          );
        })}
        {list.length === 0 ? (
          <li className="px-3 py-12 text-center text-muted-foreground">No grinders match “{query}”.</li>
        ) : null}
      </ul>
    </>
  );
}
