"use client";

import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

/** 参数名：虚线下划线，悬停或聚焦时解释这个参数是什么（功能 6.6）。 */
export function SpecLabel({
  label,
  description,
  className,
}: {
  label: string;
  description: string;
  className?: string;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          className={cn(
            "cursor-help text-left underline decoration-input decoration-dotted underline-offset-4 hover:decoration-muted-foreground",
            className,
          )}
        >
          {label}
        </button>
      </TooltipTrigger>
      <TooltipContent side="top" className="max-w-64 leading-snug">
        {description}
      </TooltipContent>
    </Tooltip>
  );
}
