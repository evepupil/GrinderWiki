"use client";

import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import type { ReactNode } from "react";
import { MissingValue } from "@/components/catalog/missing-value";
import { ProductTile } from "@/components/catalog/product-tile";
import { SpecLabel } from "@/components/catalog/spec-label";
import { displaySpec } from "@/lib/catalog/display";
import { paramDescription, paramName } from "@/lib/catalog/parameters";
import { sortFieldFor, sortIdOf, sortParts, type SortId } from "@/lib/catalog/sort";
import { productHref } from "@/lib/catalog/specs";
import type { Product } from "@/lib/catalog/types";
import { missingState, valueState } from "@/lib/catalog/value-status";
import { useI18n } from "@/lib/i18n/provider";
import { cn } from "@/lib/utils";

/**
 * 表格看法（功能 7.1）：一行一款，适合横着比数字。手机上左右滑。能选哪些列来自站点包的 table。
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
  const i18n = useI18n();
  const site = i18n.site;
  const defs = columns.flatMap((key) => site.paramByKey.get(key) ?? []);
  const current = sortParts(site, sort);
  return (
    <div className="mt-6 overflow-x-auto rounded-xl border border-border bg-card">
      <table className="w-full min-w-[720px] text-sm">
        <thead>
          <tr className="border-b border-border text-left text-muted-foreground">
            <th scope="col" className="py-3 pr-3 pl-4 font-medium">
              {i18n.t("catalog.productColumn")}
            </th>
            {defs.map((def) => {
              const field = sortFieldFor(site, def.key);
              const active = field && current?.field.id === field.id ? current.dir : undefined;
              const Icon = active === "asc" ? ArrowUp : active === "desc" ? ArrowDown : ArrowUpDown;
              const name = paramName(i18n, def.key);
              return (
                <th
                  key={def.key}
                  scope="col"
                  aria-sort={active === "asc" ? "ascending" : active === "desc" ? "descending" : undefined}
                  className="px-3 py-3 font-medium whitespace-nowrap"
                >
                  <span className="inline-flex items-center gap-0.5">
                    <SpecLabel label={name} description={paramDescription(i18n, def.key)} />
                    {field ? (
                      <button
                        type="button"
                        aria-label={i18n.t("sortMenu.byColumn", { name: i18n.lower(name) })}
                        onClick={() => {
                          const [first, second] = field.directions;
                          onSortChange(sortIdOf(field, active === first ? second : first));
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
              <span className="sr-only">{i18n.t("catalog.compareColumn")}</span>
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
                    <a href={productHref(i18n, product)} className="font-medium hover:underline">
                      {product.model}
                    </a>
                    <p className="text-muted-foreground">{product.brand}</p>
                  </div>
                </div>
              </td>
              {defs.map((def) => {
                const value = displaySpec(i18n, def.key, product.specs[def.key]);
                return (
                  <td
                    key={def.key}
                    className={cn(
                      "px-3 py-3 tabular-nums",
                      def.type === "text" ? "max-w-56 min-w-40" : "whitespace-nowrap",
                    )}
                  >
                    {value ? (
                      <>
                        {value.text}
                        {value.metric ? <span className="text-muted-foreground"> ({value.metric})</span> : null}
                      </>
                    ) : (
                      <MissingValue i18n={i18n} state={missingState(valueState(i18n.site, product, def.key))} />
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
