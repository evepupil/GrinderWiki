"use client";

import { ChevronDown } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { paramName } from "@/lib/catalog/parameters";
import { DEFAULT_SORT, sortFields, sortIdOf, sortLabel, sortShortLabel, type SortId } from "@/lib/catalog/sort";
import { numericSpan } from "@/lib/catalog/specs";
import type { Product } from "@/lib/catalog/types";
import { useI18n } from "@/lib/i18n/provider";
import { cn } from "@/lib/utils";
import { toolbarPill } from "./toolbar-styles";

/** 当前结果里至少这么多款有这项数值，排序面板里才列出这个参数。 */
const MIN_SORTABLE = 2;

function Option({
  active,
  label,
  onSelect,
  children,
}: {
  active: boolean;
  label: string;
  onSelect: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      aria-label={label}
      onClick={onSelect}
      className={cn(
        "h-8 min-w-0 flex-1 truncate rounded-md px-2 text-[13px] font-medium text-muted-foreground transition hover:text-foreground",
        active && "bg-card text-foreground shadow-[0_1px_3px_rgb(0_0_0/0.12)]",
      )}
    >
      {children}
    </button>
  );
}

/**
 * 排序面板（功能 7.11）：上面是新款在前和按名字，下面每个数值参数一行、两个方向各一个按钮，
 * 按钮样式和筛选面板的分段按钮一致。只列当前结果里至少两款有数值的参数。
 */
export function SortMenu({
  sort,
  onSortChange,
  products,
}: {
  sort: SortId;
  onSortChange: (sort: SortId) => void;
  products: readonly Product[];
}) {
  const i18n = useI18n();
  const [open, setOpen] = useState(false);
  const fields = sortFields(i18n.site).filter(
    (field) => products.filter((product) => numericSpan(product, field.key) !== undefined).length >= MIN_SORTABLE,
  );
  const choose = (next: SortId) => {
    onSortChange(next);
    setOpen(false);
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger className={toolbarPill}>
        <span className="text-muted-foreground">{i18n.t("sortMenu.label")}</span> {sortLabel(i18n, sort)}
        <ChevronDown className="size-4" strokeWidth={2.25} aria-hidden="true" />
      </PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={8}
        aria-label={i18n.t("sortMenu.sortBy")}
        className="w-[22rem] max-w-[calc(100vw-2.5rem)] gap-1 rounded-2xl p-3 shadow-float"
      >
        <div className="flex gap-1 rounded-lg bg-muted p-0.5">
          <Option
            active={sort === DEFAULT_SORT}
            label={i18n.t("sortMenu.byNewest")}
            onSelect={() => choose(DEFAULT_SORT)}
          >
            {i18n.t("sortMenu.newest")}
          </Option>
          <Option active={sort === "name"} label={i18n.t("sortMenu.byName")} onSelect={() => choose("name")}>
            {i18n.t("sortMenu.name")}
          </Option>
        </div>
        {fields.length > 0 ? <div className="my-2 h-px bg-border" aria-hidden="true" /> : null}
        {fields.map((field) => {
          const name = paramName(i18n, field.key);
          return (
            <div key={field.id} className="flex items-center gap-3">
              <span className="w-24 shrink-0 truncate text-sm">{name}</span>
              <div className="flex flex-1 gap-1 rounded-lg bg-muted p-0.5">
                {field.directions.map((dir) => {
                  const id = sortIdOf(field, dir);
                  const short = sortShortLabel(i18n, field, dir);
                  return (
                    <Option
                      key={dir}
                      active={sort === id}
                      label={i18n.t("sortMenu.byChoice", { name: i18n.lower(name), choice: i18n.lower(short) })}
                      onSelect={() => choose(id)}
                    >
                      {short}
                    </Option>
                  );
                })}
              </div>
            </div>
          );
        })}
      </PopoverContent>
    </Popover>
  );
}
