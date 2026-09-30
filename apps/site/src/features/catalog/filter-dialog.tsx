"use client";

import { X } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { SiteIcon } from "@/components/site/site-icon";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { countryName } from "@/lib/catalog/countries";
import {
  activeFilterCount,
  BRANDS_FACET,
  countFeature,
  COUNTRIES_FACET,
  countOptions,
  EMPTY_FILTERS,
  filterAnyLabel,
  filterOptionLabel,
  filterOptions,
  filterTitle,
  histogram,
  matchesFilters,
  numericBounds,
  withChoice,
  withFeature,
  withRange,
  type FilterState,
  type ParamFilter,
} from "@/lib/catalog/filters";
import type { Product } from "@/lib/catalog/types";
import { useI18n } from "@/lib/i18n/provider";
import type { I18n } from "@/lib/i18n/translator";
import { rangeScale } from "@/lib/i18n/units";
import { paramOf } from "@/lib/site/model";
import { cn } from "@/lib/utils";
import { FilterSection, RangeFilter, SegmentedControl, ToggleChip } from "./filter-controls";

interface FilterDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 当前分类和关键词下的产品，命中数按它算。 */
  scope: readonly Product[];
  /** 全部产品，滑块两端按它定，换分类时刻度不跳。 */
  allProducts: readonly Product[];
  brands: readonly string[];
  /** 品牌所在国家，两位国家代码；只有一个国家时不显示这一组。 */
  countries: readonly string[];
  filters: FilterState;
  onApply: (filters: FilterState) => void;
}

/** 筛选面板：电脑上是居中弹窗，手机上铺满屏幕（功能 1.3、7.2～7.9、7.16）。 */
export function FilterDialog({ open, onOpenChange, ...panelProps }: FilterDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="flex h-dvh max-h-dvh w-full max-w-full flex-col gap-0 overflow-hidden rounded-none p-0 sm:h-auto sm:max-h-[min(90dvh,880px)] sm:max-w-[720px] sm:rounded-2xl"
      >
        {/* 每次打开都从当前条件重新开始，关掉不保存草稿。 */}
        {open ? <FilterPanel {...panelProps} onDone={() => onOpenChange(false)} /> : null}
      </DialogContent>
    </Dialog>
  );
}

type PanelProps = Omit<FilterDialogProps, "open" | "onOpenChange"> & { onDone: () => void };

/** 分组的顺序照站点包的 filters；功能开关收在一节「Features」里，放在第一个开关的位置。 */
function FilterPanel({ scope, allProducts, brands, countries, filters, onApply, onDone }: PanelProps) {
  const i18n = useI18n();
  const site = i18n.site;
  const [draft, setDraft] = useState<FilterState>(filters);
  const update = (next: FilterState) => setDraft(next);
  const matching = useMemo(() => scope.filter((p) => matchesFilters(site, p, draft)).length, [site, scope, draft]);
  const features = site.display.filters.filter(
    (filter): filter is ParamFilter => !("builtin" in filter) && filter.control === "feature",
  );

  const sections: ReactNode[] = [];
  let featuresPlaced = false;
  for (const filter of site.display.filters) {
    if ("builtin" in filter) {
      if (filter.builtin === "brands" && brands.length > 1) {
        // 品牌页上品牌已经固定，不再出现品牌一节。
        sections.push(
          <CheckList
            key="brands"
            title={i18n.t("filterPanel.brand")}
            options={brands}
            label={(brand) => brand}
            counts={countOptions(site, scope, draft, BRANDS_FACET, brands)}
            selected={draft.brands}
            onChange={(next) => update({ ...draft, brands: next })}
          />,
        );
      } else if (filter.builtin === "countries" && countries.length > 1) {
        sections.push(
          <CheckList
            key="countries"
            title={i18n.t("filterPanel.country")}
            options={countries}
            label={(code) => countryName(i18n, code)}
            counts={countOptions(site, scope, draft, COUNTRIES_FACET, countries)}
            selected={draft.countries}
            onChange={(next) => update({ ...draft, countries: next })}
          />,
        );
      } else if (filter.builtin === "availability") {
        sections.push(
          <FilterSection key="availability" title={i18n.t("filterPanel.availability")}>
            <label className="flex cursor-pointer items-center justify-between gap-6 text-base">
              {i18n.t("filterPanel.includeUnavailable")}
              <Switch
                checked={draft.includeUnavailable}
                onCheckedChange={(includeUnavailable) => update({ ...draft, includeUnavailable })}
                className="data-[size=default]:h-8 data-[size=default]:w-12 [&>span]:group-data-[size=default]/switch:size-7"
              />
            </label>
          </FilterSection>,
        );
      }
      continue;
    }
    if (filter.control === "choice") {
      sections.push(
        <ChoiceSection key={filter.id} i18n={i18n} filter={filter} scope={scope} draft={draft} onChange={update} />,
      );
    } else if (filter.control === "range") {
      sections.push(
        <RangeSection
          key={filter.id}
          i18n={i18n}
          filter={filter}
          scope={scope}
          allProducts={allProducts}
          draft={draft}
          onChange={update}
        />,
      );
    } else if (!featuresPlaced) {
      featuresPlaced = true;
      sections.push(
        <FilterSection key="features" title={i18n.t("filterPanel.features")}>
          <div className="flex flex-wrap gap-3">
            {features.map((feature) => {
              const on = draft.features.includes(feature.id);
              return (
                <ToggleChip
                  key={feature.id}
                  pressed={on}
                  onToggle={() => update(withFeature(draft, feature.id, !on))}
                  icon={<SiteIcon name={feature.icon ?? "circle-dot"} className="size-5" />}
                  label={filterTitle(i18n, feature)}
                  count={countFeature(site, scope, draft, feature)}
                />
              );
            })}
          </div>
        </FilterSection>,
      );
    }
  }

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
        <DialogTitle className="text-base font-semibold">{i18n.t("filterPanel.title")}</DialogTitle>
        <DialogDescription className="sr-only">{i18n.t("filterPanel.description")}</DialogDescription>
      </header>

      <div className="flex-1 overflow-y-auto px-6">{sections}</div>

      <footer className="flex shrink-0 items-center justify-between border-t border-border px-6 py-4">
        <button
          type="button"
          disabled={activeFilterCount(draft) === 0}
          onClick={() => setDraft(EMPTY_FILTERS)}
          className="rounded-lg px-2 py-2 text-base font-semibold underline underline-offset-2 disabled:cursor-not-allowed disabled:text-muted-foreground disabled:no-underline"
        >
          {i18n.t("filterPanel.clearAll")}
        </button>
        <Button
          disabled={matching === 0}
          onClick={() => {
            onApply(draft);
            onDone();
          }}
          className="h-12 rounded-lg px-6 text-base font-semibold"
        >
          {matching === 0 ? i18n.t("filterPanel.noMatches") : i18n.t("filterPanel.show", { count: matching })}
        </Button>
      </footer>
    </>
  );
}

interface SectionProps {
  i18n: I18n;
  filter: ParamFilter;
  scope: readonly Product[];
  draft: FilterState;
  onChange: (next: FilterState) => void;
}

/** 几选一，例如磨豆机类型：「不限」加上每个选项，旁边写选了还剩几款。 */
function ChoiceSection({ i18n, filter, scope, draft, onChange }: SectionProps) {
  const options = filterOptions(i18n.site, filter);
  const counts = useMemo(
    () => countOptions(i18n.site, scope, draft, filter.id, options),
    [i18n, scope, draft, filter, options],
  );
  const title = filterTitle(i18n, filter);
  return (
    <FilterSection title={title} help={i18n.maybe(["filters", filter.id, "help"])}>
      <SegmentedControl
        label={title}
        value={draft.choices[filter.id] ?? null}
        onChange={(value) => onChange(withChoice(draft, filter.id, value))}
        options={[
          { value: null, label: filterAnyLabel(i18n, filter) },
          ...options.map((option) => ({
            value: option,
            label: filterOptionLabel(i18n, filter, option),
            count: counts.get(option),
          })),
        ]}
      />
    </FilterSection>
  );
}

/** 数值区间，例如磨盘尺寸：分布小图 + 双滑块；单位按这种语言的习惯（美国单位或公制）。 */
function RangeSection({
  i18n,
  filter,
  scope,
  allProducts,
  draft,
  onChange,
}: SectionProps & { allProducts: readonly Product[] }) {
  const bounds = useMemo(() => numericBounds(allProducts, filter.param), [allProducts, filter]);
  const buckets = useMemo(
    () =>
      bounds
        ? histogram(
            scope.filter((p) => matchesFilters(i18n.site, p, draft, filter.id)),
            filter.param,
            bounds,
            16,
          )
        : [],
    [i18n, scope, draft, filter, bounds],
  );
  if (bounds === null) return null;
  const step = filter.step ?? 1;
  const scale = rangeScale(i18n, paramOf(i18n.site, filter.param), step);
  const title = filterTitle(i18n, filter);
  return (
    <FilterSection title={title} help={i18n.maybe(["filters", filter.id, "help"])}>
      <RangeFilter
        label={title}
        bounds={bounds}
        value={draft.ranges[filter.id] ?? null}
        step={step}
        histogram={buckets}
        onChange={(range) => onChange(withRange(draft, filter.id, range))}
        toDisplay={scale.toDisplay}
        fromDisplay={scale.fromDisplay}
        unit={scale.unit}
        decimals={scale.decimals}
      />
    </FilterSection>
  );
}

/** 多选的勾选列表：品牌、品牌国家；选了没结果的项置灰。 */
function CheckList({
  title,
  options,
  label,
  counts,
  selected,
  onChange,
}: {
  title: string;
  options: readonly string[];
  label: (value: string) => string;
  counts: ReadonlyMap<string, number>;
  selected: readonly string[];
  onChange: (next: string[]) => void;
}) {
  return (
    <FilterSection title={title}>
      <div className="grid gap-x-10 gap-y-4 sm:grid-cols-2">
        {options.map((value) => {
          const count = counts.get(value) ?? 0;
          const checked = selected.includes(value);
          const disabled = count === 0 && !checked;
          return (
            <label
              key={value}
              className={cn(
                "flex cursor-pointer items-center gap-4 text-base",
                disabled && "cursor-not-allowed opacity-40",
              )}
            >
              <Checkbox
                checked={checked}
                disabled={disabled}
                onCheckedChange={(state) =>
                  onChange(state === true ? [...selected, value] : selected.filter((item) => item !== value))
                }
                className="size-6 rounded-md"
              />
              <span className="flex-1">{label(value)}</span>
              <span className="text-sm text-muted-foreground tabular-nums">{count}</span>
            </label>
          );
        })}
      </div>
    </FilterSection>
  );
}
