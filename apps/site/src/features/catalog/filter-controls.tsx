"use client";

import { CircleHelp } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Slider } from "@/components/ui/slider";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { NumericRange } from "@/lib/catalog/types";
import { useI18n } from "@/lib/i18n/provider";
import { cn } from "@/lib/utils";

/** 筛选面板里的一节：标题，旁边的小问号解释这个参数（功能 7.14）。 */
export function FilterSection({
  title,
  help,
  children,
}: {
  title: string;
  help?: string | undefined;
  children: ReactNode;
}) {
  const i18n = useI18n();
  return (
    <section className="border-b border-border py-7 last:border-b-0">
      <div className="mb-5 flex items-center gap-1">
        <h3 className="text-lg font-semibold tracking-[-0.01em]">{title}</h3>
        {help ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                aria-label={i18n.t("filterPanel.about", { name: i18n.lower(title) })}
                className="grid size-7 place-items-center rounded-full text-muted-foreground transition-colors hover:text-foreground"
              >
                <CircleHelp className="size-4" strokeWidth={2} aria-hidden="true" />
              </button>
            </TooltipTrigger>
            <TooltipContent side="top" className="max-w-64 leading-snug">
              {help}
            </TooltipContent>
          </Tooltip>
        ) : null}
      </div>
      {children}
    </section>
  );
}

export interface SegmentOption {
  value: string | null;
  label: string;
  /** 选了还剩几款；为 0 时这项置灰。 */
  count?: number | undefined;
}

/** 几选一的分段按钮，照 Airbnb 筛选面板里的「Type of place」。 */
export function SegmentedControl({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly SegmentOption[];
  value: string | null;
  onChange: (value: string | null) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="grid auto-cols-fr grid-flow-col gap-1 rounded-xl bg-muted p-1">
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <button
            key={option.value ?? "any"}
            type="button"
            role="radio"
            aria-checked={selected}
            disabled={option.count === 0 && !selected}
            onClick={() => onChange(option.value)}
            className={cn(
              "flex h-11 min-w-0 items-center justify-center gap-1.5 rounded-lg px-2 text-sm font-medium text-muted-foreground transition hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40",
              selected && "bg-card text-foreground shadow-[0_1px_3px_rgb(0_0_0/0.12)]",
            )}
          >
            <span className="truncate">{option.label}</span>
            {option.count !== undefined ? (
              <span className="text-xs text-muted-foreground tabular-nums">{option.count}</span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

interface RangeFilterProps {
  label: string;
  /** 全部产品的最小、最大值，内部单位（毫米、克）。 */
  bounds: NumericRange;
  /** 当前选的区间；null 表示不限。 */
  value: NumericRange | null;
  step: number;
  histogram: readonly number[];
  onChange: (range: NumericRange | null) => void;
  /** 内部单位和显示单位之间的换算，例如克和磅。 */
  toDisplay: (value: number) => number;
  fromDisplay: (value: number) => number;
  unit: string;
  decimals: number;
}

/** 数值区间筛选：分布小图 + 双滑块 + 可直接填写的最小、最大值（功能 7.2）。 */
export function RangeFilter({
  label,
  bounds,
  value,
  step,
  histogram,
  onChange,
  toDisplay,
  fromDisplay,
  unit,
  decimals,
}: RangeFilterProps) {
  const i18n = useI18n();
  const current = value ?? bounds;
  const peak = Math.max(1, ...histogram);
  const bucket = (bounds.max - bounds.min) / Math.max(1, histogram.length);

  function commit(next: NumericRange) {
    const clamp = (v: number) => Math.min(bounds.max, Math.max(bounds.min, v));
    let min = clamp(next.min);
    let max = clamp(next.max);
    if (min > max) [min, max] = [max, min];
    // 拉回到两端等于不限，网址里就不写这个条件。
    onChange(min <= bounds.min && max >= bounds.max ? null : { min, max });
  }

  // 输入框里的数字按语言写小数点（德语写逗号），不加千位分隔，方便直接改。
  const format = (v: number) =>
    i18n.number(toDisplay(v), { minimumFractionDigits: decimals, maximumFractionDigits: decimals, useGrouping: false });

  return (
    <div>
      <div aria-hidden="true" className="flex h-14 items-end gap-1 px-3.5">
        {histogram.map((count, index) => {
          const low = bounds.min + index * bucket;
          const inRange = low + bucket >= current.min && low <= current.max;
          return (
            <div
              key={index}
              className={cn("flex-1 rounded-t-sm transition-colors", inRange ? "bg-foreground/85" : "bg-input")}
              style={{ height: count === 0 ? "2px" : `${Math.max(16, (count / peak) * 100)}%` }}
            />
          );
        })}
      </div>
      <Slider
        aria-label={label}
        min={bounds.min}
        max={bounds.max}
        step={step}
        minStepsBetweenThumbs={0}
        value={[current.min, current.max]}
        onValueChange={(values) => {
          const [min = current.min, max = current.max] = values;
          commit({ min, max });
        }}
      />
      <div className="mt-6 flex items-center gap-4">
        <NumberBox
          key={`min-${format(current.min)}`}
          label={i18n.t("filterPanel.minimum")}
          text={format(current.min)}
          unit={unit}
          onCommit={(v) => commit({ min: fromDisplay(v), max: current.max })}
        />
        <span aria-hidden="true" className="h-px w-4 shrink-0 bg-input" />
        <NumberBox
          key={`max-${format(current.max)}`}
          label={i18n.t("filterPanel.maximum")}
          text={format(current.max)}
          unit={unit}
          onCommit={(v) => commit({ min: current.min, max: fromDisplay(v) })}
        />
      </div>
    </div>
  );
}

function NumberBox({
  label,
  text,
  unit,
  onCommit,
}: {
  label: string;
  text: string;
  unit: string;
  onCommit: (value: number) => void;
}) {
  const [draft, setDraft] = useState(text);
  function finish() {
    const value = Number.parseFloat(draft.replace(",", "."));
    if (Number.isFinite(value)) onCommit(value);
    else setDraft(text);
  }
  return (
    <label className="flex h-14 flex-1 flex-col items-center justify-center rounded-full border border-input bg-card px-4 transition focus-within:border-foreground focus-within:ring-1 focus-within:ring-foreground">
      <span className="text-xs text-muted-foreground">{label}</span>
      <span className="flex items-baseline justify-center gap-0.5">
        <input
          inputMode="decimal"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={finish}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              finish();
            }
          }}
          className="field-sizing-content min-w-[2ch] max-w-[6ch] bg-transparent text-right text-base tabular-nums focus-visible:outline-none"
        />
        <span className="text-sm text-muted-foreground">{unit}</span>
      </span>
    </label>
  );
}

/** 功能开关小胶囊，照 Airbnb 的设施筛选。 */
export function ToggleChip({
  pressed,
  onToggle,
  icon,
  label,
  count,
}: {
  pressed: boolean;
  onToggle: () => void;
  icon: ReactNode;
  label: string;
  count: number;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      disabled={count === 0 && !pressed}
      onClick={onToggle}
      className="flex h-12 items-center gap-2.5 rounded-full border border-input bg-card px-5 text-sm font-medium transition hover:border-foreground disabled:cursor-not-allowed disabled:opacity-40 aria-pressed:border-foreground aria-pressed:bg-muted aria-pressed:ring-1 aria-pressed:ring-foreground"
    >
      {icon}
      {label}
      <span className="text-muted-foreground tabular-nums">{count}</span>
    </button>
  );
}
