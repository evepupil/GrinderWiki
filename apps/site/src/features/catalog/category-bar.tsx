"use client";

import { SlidersHorizontal } from "lucide-react";
import { SiteIcon } from "@/components/site/site-icon";
import { categoryLabel, type Category } from "@/lib/catalog/categories";
import { useI18n } from "@/lib/i18n/provider";
import { cn } from "@/lib/utils";

interface CategoryBarProps {
  categories: readonly Category[];
  active: string;
  onSelect: (id: string) => void;
  filterCount: number;
  onOpenFilters: () => void;
}

/**
 * 图标分类条 + 右侧「筛选」按钮，照 Airbnb 首页；吸在顶栏下面（功能 1.1、7.8）。
 * 只剩「全部」一类时（产品少的品牌页）不显示图标，筛选按钮靠左带上文字，也不再吸顶。
 */
export function CategoryBar({ categories, active, onSelect, filterCount, onOpenFilters }: CategoryBarProps) {
  const i18n = useI18n();
  const showCategories = categories.length > 1;
  return (
    <div className={cn(showCategories && "sticky top-[72px] z-30 bg-background md:top-20")}>
      <div
        className={cn(
          "mx-auto flex max-w-[1168px] items-center gap-4 px-5 md:gap-10 md:px-6",
          !showCategories && "pt-6",
        )}
      >
        {showCategories ? (
          <nav
            aria-label={i18n.t("catalog.categories")}
            className="no-scrollbar flex min-w-0 flex-1 gap-7 overflow-x-auto md:gap-9"
          >
            {categories.map((category) => (
              <button
                key={category.id}
                type="button"
                aria-pressed={category.id === active}
                onClick={() => onSelect(category.id)}
                className="group relative flex shrink-0 flex-col items-center gap-2 pt-4 pb-3 text-muted-foreground transition-colors hover:text-foreground aria-pressed:text-foreground"
              >
                <SiteIcon name={category.icon} className="size-6" />
                <span className="text-xs font-medium whitespace-nowrap group-aria-pressed:font-semibold">
                  {categoryLabel(i18n, category.id)}
                </span>
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 bottom-0 h-0.5 rounded-full transition-colors group-hover:bg-input group-aria-pressed:bg-foreground"
                />
              </button>
            ))}
          </nav>
        ) : null}
        <button
          type="button"
          onClick={onOpenFilters}
          aria-label={
            filterCount > 0 ? i18n.t("catalog.filtersSelected", { count: filterCount }) : i18n.t("catalog.filters")
          }
          className="relative flex h-12 shrink-0 items-center gap-2 rounded-xl border border-input bg-card px-4 text-xs font-semibold transition hover:border-foreground"
        >
          <SlidersHorizontal className="size-4" strokeWidth={2} aria-hidden="true" />
          <span className={cn(showCategories && "hidden sm:inline")}>{i18n.t("catalog.filters")}</span>
          {filterCount > 0 ? (
            <span className="absolute -top-1.5 -right-1.5 grid size-5 place-items-center rounded-full bg-foreground text-[10px] font-bold text-background">
              {filterCount}
            </span>
          ) : null}
        </button>
      </div>
    </div>
  );
}
