"use client";

import { Scale, X } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import {
  activeFilterCount,
  countOptions,
  EMPTY_FILTERS,
  histogram,
  matchesFilters,
  numericBounds,
  OPTION_VALUES,
  type FilterState,
} from "@/lib/catalog/filters";
import { countryName } from "@/lib/catalog/countries";
import { gramsToPounds, poundsToGrams } from "@/lib/catalog/format";
import { booleanValue } from "@/lib/catalog/specs";
import type { Product } from "@/lib/catalog/types";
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

function FilterPanel({ scope, allProducts, brands, countries, filters, onApply, onDone }: PanelProps) {
  const [draft, setDraft] = useState<FilterState>(filters);
  const update = (patch: Partial<FilterState>) => setDraft((current) => ({ ...current, ...patch }));

  const burrBounds = useMemo(() => numericBounds(allProducts, "burr_diameter"), [allProducts]);
  const weightBounds = useMemo(() => numericBounds(allProducts, "weight"), [allProducts]);

  const matching = useMemo(() => scope.filter((p) => matchesFilters(p, draft)).length, [scope, draft]);
  const brandCounts = useMemo(() => countOptions(scope, draft, "brands", brands), [scope, draft, brands]);
  const countryCounts = useMemo(() => countOptions(scope, draft, "countries", countries), [scope, draft, countries]);
  const typeCounts = useMemo(() => countOptions(scope, draft, "type", OPTION_VALUES.type), [scope, draft]);
  const shapeCounts = useMemo(() => countOptions(scope, draft, "shape", OPTION_VALUES.shape), [scope, draft]);
  const adjustmentCounts = useMemo(
    () => countOptions(scope, draft, "adjustment", OPTION_VALUES.adjustment),
    [scope, draft],
  );
  const scaleCount = useMemo(
    () => scope.filter((p) => matchesFilters(p, draft, "scale") && booleanValue(p, "scale_dosing") === true).length,
    [scope, draft],
  );
  const burrHistogram = useMemo(
    () =>
      burrBounds
        ? histogram(
            scope.filter((p) => matchesFilters(p, draft, "burr")),
            "burr_diameter",
            burrBounds,
            16,
          )
        : [],
    [scope, draft, burrBounds],
  );
  const weightHistogram = useMemo(
    () =>
      weightBounds
        ? histogram(
            scope.filter((p) => matchesFilters(p, draft, "weight")),
            "weight",
            weightBounds,
            16,
          )
        : [],
    [scope, draft, weightBounds],
  );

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
        <DialogTitle className="text-base font-semibold">Filters</DialogTitle>
        <DialogDescription className="sr-only">Narrow down grinders by their specifications.</DialogDescription>
      </header>

      <div className="flex-1 overflow-y-auto px-6">
        <FilterSection
          title="Grinder type"
          help="Electric grinders run on a motor; hand grinders are turned with a crank."
        >
          <SegmentedControl
            label="Grinder type"
            value={draft.type}
            onChange={(type) => update({ type })}
            options={[
              { value: null, label: "Any type" },
              { value: "electric", label: "Electric", count: typeCounts.get("electric") },
              { value: "manual", label: "Manual", count: typeCounts.get("manual") },
            ]}
          />
        </FilterSection>

        {burrBounds ? (
          <FilterSection title="Burr size" help="Nominal diameter of the burr set.">
            <RangeFilter
              label="Burr size"
              bounds={burrBounds}
              value={draft.burr}
              step={1}
              histogram={burrHistogram}
              onChange={(burr) => update({ burr })}
              toDisplay={(v) => v}
              fromDisplay={(v) => v}
              unit="mm"
              decimals={0}
            />
          </FilterSection>
        ) : null}

        {weightBounds ? (
          <FilterSection title="Weight" help="Product weight without packaging.">
            <RangeFilter
              label="Weight"
              bounds={weightBounds}
              value={draft.weight}
              step={20}
              histogram={weightHistogram}
              onChange={(weight) => update({ weight })}
              toDisplay={gramsToPounds}
              fromDisplay={poundsToGrams}
              unit="lb"
              decimals={1}
            />
          </FilterSection>
        ) : null}

        <FilterSection
          title="Burr shape"
          help="Flat burrs are two parallel rings; conical burrs are a cone turning inside a ring."
        >
          <SegmentedControl
            label="Burr shape"
            value={draft.shape}
            onChange={(shape) => update({ shape })}
            options={[
              { value: null, label: "Any shape" },
              { value: "flat", label: "Flat", count: shapeCounts.get("flat") },
              { value: "conical", label: "Conical", count: shapeCounts.get("conical") },
            ]}
          />
        </FilterSection>

        <FilterSection
          title="Adjustment"
          help="Stepped grinders click between fixed settings; stepless ones adjust continuously."
        >
          <SegmentedControl
            label="Adjustment"
            value={draft.adjustment}
            onChange={(adjustment) => update({ adjustment })}
            options={[
              { value: null, label: "Any" },
              { value: "stepped", label: "Stepped", count: adjustmentCounts.get("stepped") },
              { value: "stepless", label: "Stepless", count: adjustmentCounts.get("stepless") },
            ]}
          />
        </FilterSection>

        {/* 品牌页上品牌已经固定，不再出现品牌一节。 */}
        {brands.length > 1 ? (
          <FilterSection title="Brand">
            <div className="grid gap-x-10 gap-y-4 sm:grid-cols-2">
              {brands.map((brand) => {
                const count = brandCounts.get(brand) ?? 0;
                const checked = draft.brands.includes(brand);
                const disabled = count === 0 && !checked;
                return (
                  <label
                    key={brand}
                    className={cn(
                      "flex cursor-pointer items-center gap-4 text-base",
                      disabled && "cursor-not-allowed opacity-40",
                    )}
                  >
                    <Checkbox
                      checked={checked}
                      disabled={disabled}
                      onCheckedChange={(state) =>
                        update({
                          brands: state === true ? [...draft.brands, brand] : draft.brands.filter((b) => b !== brand),
                        })
                      }
                      className="size-6 rounded-md"
                    />
                    <span className="flex-1">{brand}</span>
                    <span className="text-sm text-muted-foreground tabular-nums">{count}</span>
                  </label>
                );
              })}
            </div>
          </FilterSection>
        ) : null}

        {countries.length > 1 ? (
          <FilterSection title="Brand country">
            <div className="grid gap-x-10 gap-y-4 sm:grid-cols-2">
              {countries.map((code) => {
                const count = countryCounts.get(code) ?? 0;
                const checked = draft.countries.includes(code);
                const disabled = count === 0 && !checked;
                return (
                  <label
                    key={code}
                    className={cn(
                      "flex cursor-pointer items-center gap-4 text-base",
                      disabled && "cursor-not-allowed opacity-40",
                    )}
                  >
                    <Checkbox
                      checked={checked}
                      disabled={disabled}
                      onCheckedChange={(state) =>
                        update({
                          countries:
                            state === true ? [...draft.countries, code] : draft.countries.filter((c) => c !== code),
                        })
                      }
                      className="size-6 rounded-md"
                    />
                    <span className="flex-1">{countryName(code)}</span>
                    <span className="text-sm text-muted-foreground tabular-nums">{count}</span>
                  </label>
                );
              })}
            </div>
          </FilterSection>
        ) : null}

        <FilterSection title="Features">
          <ToggleChip
            pressed={draft.scale}
            onToggle={() => update({ scale: !draft.scale })}
            icon={<Scale className="size-5" strokeWidth={1.5} aria-hidden="true" />}
            label="Built-in scale"
            count={scaleCount}
          />
        </FilterSection>

        <FilterSection title="Availability">
          <label className="flex cursor-pointer items-center justify-between gap-6 text-base">
            Include discontinued
            <Switch
              checked={draft.includeUnavailable}
              onCheckedChange={(includeUnavailable) => update({ includeUnavailable })}
              className="data-[size=default]:h-8 data-[size=default]:w-12 [&>span]:group-data-[size=default]/switch:size-7"
            />
          </label>
        </FilterSection>
      </div>

      <footer className="flex shrink-0 items-center justify-between border-t border-border px-6 py-4">
        <button
          type="button"
          disabled={activeFilterCount(draft) === 0}
          onClick={() => setDraft(EMPTY_FILTERS)}
          className="rounded-lg px-2 py-2 text-base font-semibold underline underline-offset-2 disabled:cursor-not-allowed disabled:text-muted-foreground disabled:no-underline"
        >
          Clear all
        </button>
        <Button
          disabled={matching === 0}
          onClick={() => {
            onApply(draft);
            onDone();
          }}
          className="h-12 rounded-lg px-6 text-base font-semibold"
        >
          {matching === 0 ? "No matches" : `Show ${matching} grinder${matching === 1 ? "" : "s"}`}
        </Button>
      </footer>
    </>
  );
}
