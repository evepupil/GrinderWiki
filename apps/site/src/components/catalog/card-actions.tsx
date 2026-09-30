"use client";

import { ArrowLeftRight, Check, Plus } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useI18n } from "@/lib/i18n/provider";

// 卡片右上角的圆形小按钮，位置和样子照 Airbnb 卡片上的爱心。
const roundButton =
  "grid size-8 place-items-center rounded-full bg-card text-foreground shadow-[0_1px_4px_rgb(0_0_0/0.18)] transition hover:scale-105 disabled:cursor-not-allowed disabled:opacity-50 aria-pressed:bg-foreground aria-pressed:text-background";

/** 加入 / 移出对比（功能 7.17）。 */
export function CompareToggle({
  name,
  selected,
  disabled,
  onToggle,
}: {
  name: string;
  selected: boolean;
  disabled: boolean;
  onToggle: () => void;
}) {
  const i18n = useI18n();
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-pressed={selected}
          aria-label={i18n.t(selected ? "cardActions.remove" : "cardActions.add", { name })}
          disabled={disabled}
          onClick={onToggle}
          className={roundButton}
        >
          {selected ? (
            <Check className="size-4" strokeWidth={2.75} aria-hidden="true" />
          ) : (
            <Plus className="size-4" strokeWidth={2.75} aria-hidden="true" />
          )}
        </button>
      </TooltipTrigger>
      <TooltipContent sideOffset={6}>
        {i18n.t(selected ? "cardActions.removeTip" : "cardActions.addTip")}
      </TooltipContent>
    </Tooltip>
  );
}

/** 产品页相近型号卡片上的按钮：直接打开「这款 vs 那款」的对比（功能 6.8、10.3）。 */
export function CompareWithLink({ href, label }: { href: string; label: string }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <a href={href} aria-label={label} className={roundButton}>
          <ArrowLeftRight className="size-4" strokeWidth={2.5} aria-hidden="true" />
        </a>
      </TooltipTrigger>
      <TooltipContent sideOffset={6}>{label}</TooltipContent>
    </Tooltip>
  );
}
