"use client";

import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import type { ReactNode } from "react";
import { ProductTile } from "@/components/catalog/product-tile";
import { SpecLabel } from "@/components/catalog/spec-label";
import { displaySpec } from "@/lib/catalog/display";
import { parameterDef } from "@/lib/catalog/parameters";
import { sortFieldFor, sortIdOf, sortParts, type SortId } from "@/lib/catalog/sort";
import type { Product } from "@/lib/catalog/types";
import { cn } from "@/lib/utils";

/** 表格里能选的列（功能 7.13），以及默认显示的几列。 */
export const TABLE_COLUMNS = [
  "grinder_type",
  "burr_shape",
  "burr_diameter",
  "burr_material",
  "adjustment",
  "settings",
  "grind_speed",
  "scale_dosing",
  "capacity",
  "weight",
  "height",
  "width",
  "length",
  "power",
  "rpm",
] as const;

export const DEFAULT_COLUMNS: readonly string[] = ["burr_diameter", "burr_shape", "adjustment", "weight", "capacity"];

const WIDE_TEXT = new Set(["settings", "burr_material"]);

/**
 * 表格看法（功能 7.1）：一行一款，适合横着比数字。手机上左右滑。
 * 数值列的列头旁有排序按钮（功能 7.11）：第一次按常用的方向排，再按一次反过来。
 */
export function ResultsTable({
  products,
  columns,
  sort,
  onSortChange,
  renderAction,
}: {
  products: readonly Product[];
  columns: readonly string[];
  sort: SortId;
  onSortChange: (sort: SortId) => void;
  renderAction: (product: Product) => ReactNode;
}) {
  const defs = columns.flatMap((key) => parameterDef(key) ?? []);
  const current = sortParts(sort);
  return (
    <div className="mt-6 overflow-x-auto rounded-xl border border-border bg-card">
      <table className="w-full min-w-[720px] text-sm">
        <thead>
          <tr className="border-b border-border text-left text-muted-foreground">
            <th scope="col" className="py-3 pr-3 pl-4 font-medium">
              Grinder
            </th>
            {defs.map((def) => {
              const field = sortFieldFor(def.key);
              const active = field && current?.field.id === field.id ? current.choice.dir : undefined;
              const Icon = active === "asc" ? ArrowUp : active === "desc" ? ArrowDown : ArrowUpDown;
              return (
                <th
                  key={def.key}
                  scope="col"
                  aria-sort={active === "asc" ? "ascending" : active === "desc" ? "descending" : undefined}
                  className="px-3 py-3 font-medium whitespace-nowrap"
                >
                  <span className="inline-flex items-center gap-0.5">
                    <SpecLabel label={def.label} description={def.description} />
                    {field ? (
                      <button
                        type="button"
                        aria-label={`Sort by ${def.label.toLowerCase()}`}
                        onClick={() => {
                          const [first, second] = field.choices;
                          onSortChange(sortIdOf(field, active === first.dir ? second.dir : first.dir));
                        }}
                        className={cn(
                          "grid size-6 place-items-center rounded-full transition-colors hover:bg-muted hover:text-foreground",
                          active ? "text-foreground" : "text-muted-foreground/70",
                        )}
                      >
                        <Icon className="size-3.5" strokeWidth={2.25} aria-hidden="true" />
                      </button>
                    ) : null}
                  </span>
                </th>
              );
            })}
            <th scope="col" className="w-14 px-3">
              <span className="sr-only">Compare</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {products.map((product) => (
            <tr
              key={product.slug}
              className="border-b border-border transition-colors last:border-b-0 hover:bg-muted/40"
            >
              <td className="py-3 pr-3 pl-4">
                <div className="flex min-w-48 items-center gap-3">
                  <ProductTile
                    image={product.image}
                    fit="contain"
                    alt=""
                    sizes="48px"
                    className="size-12 shrink-0 rounded-lg"
                  />
                  <div className="min-w-0">
                    <a href={`/grinders/${product.slug}/`} className="font-medium hover:underline">
                      {product.model}
                    </a>
                    <p className="text-muted-foreground">{product.brand}</p>
                  </div>
                </div>
              </td>
              {defs.map((def) => {
                const value = displaySpec(def, product.specs[def.key]);
                return (
                  <td
                    key={def.key}
                    className={cn(
                      "px-3 py-3 tabular-nums",
                      WIDE_TEXT.has(def.key) ? "max-w-56 min-w-40" : "whitespace-nowrap",
                    )}
                  >
                    {value ? (
                      <>
                        {value.text}
                        {value.metric ? <span className="text-muted-foreground"> ({value.metric})</span> : null}
                      </>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </td>
                );
              })}
              <td className="px-3 py-3">{renderAction(product)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
