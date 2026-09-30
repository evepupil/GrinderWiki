"use client";

import { Plus, Search, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { ProductTile } from "@/components/catalog/product-tile";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { matchesQuery } from "@/lib/catalog/search";
import { distance } from "@/lib/catalog/similar";
import { productName } from "@/lib/catalog/specs";
import { factLine } from "@/lib/catalog/summary";
import type { Product } from "@/lib/catalog/types";
import { useI18n } from "@/lib/i18n/provider";

interface AddProductDialogProps {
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
export function AddProductDialog({ open, onOpenChange, ...pickerProps }: AddProductDialogProps) {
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

type PickerProps = Omit<AddProductDialogProps, "open" | "onOpenChange"> & { onDone: () => void };

function Picker({ title, products, selected, anchor, onPick, onDone }: PickerProps) {
  const i18n = useI18n();
  const [query, setQuery] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const list = useMemo(() => {
    const matching = products.filter((p) => matchesQuery(p, query));
    return anchor
      ? matching.sort((a, b) => distance(i18n.site, anchor, a) - distance(i18n.site, anchor, b))
      : matching.sort((a, b) => productName(a).localeCompare(productName(b)));
  }, [i18n, products, query, anchor]);
  const searchLabel = i18n.t("search.label");

  return (
    <>
      <header className="relative flex h-16 shrink-0 items-center justify-center border-b border-border px-6">
        <DialogClose asChild>
          <button
            type="button"
            aria-label={i18n.t("common.close")}
            className="absolute left-4 grid size-8 place-items-center rounded-full transition-colors hover:bg-muted"
          >
            <X className="size-4" strokeWidth={2.5} aria-hidden="true" />
          </button>
        </DialogClose>
        <DialogTitle className="text-base font-semibold">{title}</DialogTitle>
        <DialogDescription className="sr-only">{i18n.t("compare.pickerDescription")}</DialogDescription>
      </header>
      <div className="shrink-0 px-6 pt-5 pb-3">
        <label className="flex h-12 items-center gap-3 rounded-full border border-input bg-card px-5 transition focus-within:border-foreground focus-within:ring-1 focus-within:ring-foreground">
          <Search className="size-4 shrink-0" strokeWidth={2.5} aria-hidden="true" />
          <input
            ref={inputRef}
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={searchLabel}
            aria-label={searchLabel}
            className="h-full min-w-0 flex-1 bg-transparent text-sm focus-visible:outline-none [&::-webkit-search-cancel-button]:hidden"
          />
        </label>
      </div>
      <ul className="flex-1 overflow-y-auto px-3 pb-4">
        {list.map((product) => {
          const added = selected.includes(product.slug);
          const meta = factLine(i18n, product, i18n.site.display.picker, "picker", "short");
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
                  <span className="text-sm text-muted-foreground">{i18n.t("compare.added")}</span>
                ) : (
                  <Plus className="size-5 shrink-0 text-muted-foreground" strokeWidth={2.25} aria-hidden="true" />
                )}
              </button>
            </li>
          );
        })}
        {list.length === 0 ? (
          <li className="px-3 py-12 text-center text-muted-foreground">{i18n.t("compare.noResults", { query })}</li>
        ) : null}
      </ul>
    </>
  );
}
