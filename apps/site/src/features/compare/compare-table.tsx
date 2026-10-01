"use client";

import { ArrowLeftRight, ChevronDown, Plus, X } from "lucide-react";
import { Fragment, useMemo, useRef, useState, type ReactNode } from "react";
import { MissingValue } from "@/components/catalog/missing-value";
import { ProductTile } from "@/components/catalog/product-tile";
import { SourceMarks } from "@/components/catalog/source-marks";
import { SpecLabel } from "@/components/catalog/spec-label";
import { bestProducts, isSameAcross } from "@/lib/catalog/differences";
import { displaySpec } from "@/lib/catalog/display";
import { displayOrder, paramBestLabel, paramDescription, paramName, specGroups } from "@/lib/catalog/parameters";
import { numberSources, type SourceNumbering } from "@/lib/catalog/sources";
import { productHref, productName } from "@/lib/catalog/specs";
import type { Product } from "@/lib/catalog/types";
import { missingState, valueState } from "@/lib/catalog/value-status";
import { useI18n } from "@/lib/i18n/provider";
import type { ParamDef } from "@/lib/site/model";
import { cn } from "@/lib/utils";
import { MAX_ITEMS } from "./use-compare-items";

interface CompareTableProps {
  items: readonly Product[];
  onlyDifferences: boolean;
  onAdd: () => void;
  onRemove: (slug: string) => void;
  onReplace: (slug: string) => void;
}

/**
 * 并排对比表（功能 8.1～8.5、8.10）：列头吸在顶栏下方；参数按分组，可折叠；
 * 更优值加标签，值带来源角标。手机上一屏两款，左右滑看其余，列头跟着一起滑。
 */
export function CompareTable({ items, onlyDifferences, onAdd, onRemove, onReplace }: CompareTableProps) {
  const i18n = useI18n();
  const headerRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());

  const numberings = useMemo(
    () => new Map(items.map((product) => [product.slug, numberSources(product, displayOrder(i18n.site))])),
    [i18n, items],
  );
  const groups = specGroups(i18n, items);
  const showAddColumn = items.length < MAX_ITEMS;
  const columns = items.length + (showAddColumn ? 1 : 0);
  const template = { gridTemplateColumns: `var(--label-col) repeat(${columns}, minmax(var(--col-min), 1fr))` };

  function toggleGroup(id: string) {
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <div className="[--col-min:42vw] [--label-col:104px] sm:[--col-min:30vw] md:[--col-min:0px] md:[--label-col:188px]">
      <div className="sticky top-[72px] z-20 border-b border-border bg-background md:top-20">
        <div ref={headerRef} className="overflow-hidden">
          <div className="grid" style={template}>
            <div className="sticky left-0 z-10 flex items-end bg-background pb-3 text-sm text-muted-foreground tabular-nums">
              {i18n.t("compare.slots", { count: items.length, max: MAX_ITEMS })}
            </div>
            {items.map((product) => (
              <ColumnHead
                key={product.slug}
                product={product}
                onRemove={() => onRemove(product.slug)}
                onReplace={() => onReplace(product.slug)}
              />
            ))}
            {showAddColumn ? <AddColumn onAdd={onAdd} /> : null}
          </div>
        </div>
      </div>

      <div
        ref={bodyRef}
        onScroll={() => {
          if (headerRef.current && bodyRef.current) headerRef.current.scrollLeft = bodyRef.current.scrollLeft;
        }}
        className="overflow-x-auto overscroll-x-contain"
      >
        <div className="grid" style={template}>
          {groups.map((group) => {
            // 每款都用不上的参数不占一行；只要有一款用得上就显示，用不上的那几款写「不适用」。
            const rows = group.params.filter(
              (def) =>
                items.some((product) => valueState(i18n.site, product, def.key) !== "notApplicable") &&
                (!onlyDifferences || items.length < 2 || !isSameAcross(items, def.key)),
            );
            if (rows.length === 0) return null;
            const isCollapsed = collapsed.has(group.id);
            return (
              <Fragment key={group.id}>
                <div className="col-span-full pt-8 pb-2">
                  <button
                    type="button"
                    aria-expanded={!isCollapsed}
                    onClick={() => toggleGroup(group.id)}
                    className="sticky left-0 flex items-center gap-1.5 text-lg font-semibold"
                  >
                    {group.label}
                    <ChevronDown
                      className={cn("size-5 transition-transform", isCollapsed && "-rotate-90")}
                      strokeWidth={2.25}
                      aria-hidden="true"
                    />
                  </button>
                </div>
                {isCollapsed
                  ? null
                  : rows.map((def) => (
                      <Row
                        key={def.key}
                        def={def}
                        items={items}
                        numberings={numberings}
                        best={bestProducts(i18n.site, items, def.key)}
                        trailing={showAddColumn ? <div className="border-b border-border" /> : null}
                      />
                    ))}
              </Fragment>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function Row({
  def,
  items,
  numberings,
  best,
  trailing,
}: {
  def: ParamDef;
  items: readonly Product[];
  numberings: ReadonlyMap<string, SourceNumbering>;
  best: ReadonlySet<string>;
  trailing: ReactNode;
}) {
  const i18n = useI18n();
  const bestLabel = paramBestLabel(i18n, def.key);
  return (
    <>
      <div className="sticky left-0 z-10 border-b border-border bg-background py-4 pr-3 text-sm text-muted-foreground">
        <SpecLabel label={paramName(i18n, def.key)} description={paramDescription(i18n, def.key)} />
      </div>
      {items.map((product) => {
        const value = displaySpec(i18n, def.key, product.specs[def.key]);
        const numbering = numberings.get(product.slug);
        const isBest = best.has(product.slug);
        return (
          <div key={product.slug} className="min-w-0 border-b border-border px-2 py-4 break-words md:px-3">
            {value ? (
              <>
                <span className={cn("tabular-nums", isBest && "font-semibold")}>{value.text}</span>
                {value.metric ? <span className="text-muted-foreground tabular-nums"> ({value.metric})</span> : null}
                {numbering ? <SourceMarks marks={numbering.marksFor(def.key)} sources={numbering.sources} /> : null}
                {isBest && bestLabel ? (
                  <span className="ml-2 inline-block rounded-full bg-foreground px-2 py-0.5 align-middle text-[10px] font-bold tracking-wide text-background uppercase">
                    {bestLabel}
                  </span>
                ) : null}
              </>
            ) : (
              <MissingValue i18n={i18n} state={missingState(valueState(i18n.site, product, def.key))} />
            )}
          </div>
        );
      })}
      {trailing}
    </>
  );
}

const iconButton =
  "grid size-7 place-items-center rounded-full bg-card text-foreground shadow-[0_1px_4px_rgb(0_0_0/0.18)] transition hover:scale-105";

function ColumnHead({
  product,
  onRemove,
  onReplace,
}: {
  product: Product;
  onRemove: () => void;
  onReplace: () => void;
}) {
  const i18n = useI18n();
  const name = productName(product);
  return (
    <div className="min-w-0 px-2 pt-3 pb-3 md:px-3">
      <div className="relative">
        <ProductTile
          image={product.image}
          fit="contain"
          alt=""
          sizes="220px"
          className="h-28 w-full rounded-xl md:h-32"
          imageClassName="p-3"
        />
        <div className="absolute top-2 right-2 flex gap-1.5">
          <button
            type="button"
            onClick={onReplace}
            aria-label={i18n.t("compare.replace", { name })}
            className={iconButton}
          >
            <ArrowLeftRight className="size-3.5" strokeWidth={2.5} aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={onRemove}
            aria-label={i18n.t("compare.remove", { name })}
            className={iconButton}
          >
            <X className="size-3.5" strokeWidth={2.5} aria-hidden="true" />
          </button>
        </div>
      </div>
      <a href={productHref(i18n, product)} className="mt-2 block truncate font-semibold hover:underline">
        {product.model}
      </a>
      <p className="truncate text-sm text-muted-foreground">{product.brand}</p>
    </div>
  );
}

function AddColumn({ onAdd }: { onAdd: () => void }) {
  const i18n = useI18n();
  return (
    <div className="min-w-0 px-2 pt-3 pb-3 md:px-3">
      <button
        type="button"
        onClick={onAdd}
        className="grid h-28 w-full place-items-center rounded-xl border-2 border-dashed border-input text-muted-foreground transition-colors hover:border-foreground hover:text-foreground md:h-32"
      >
        <span className="flex flex-col items-center gap-1 text-sm font-medium">
          <Plus className="size-5" strokeWidth={2.25} aria-hidden="true" />
          {i18n.t("compare.add")}
        </span>
      </button>
    </div>
  );
}
