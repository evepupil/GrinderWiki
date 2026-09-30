"use client";

import { ChevronDown } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * 参数表的一组（功能 6.12）：手机上按组折叠，点组名展开，默认只展开第一组；
 * 电脑上始终展开。折起来的内容仍在页面里，搜索引擎照样读得到。
 */
export function SpecGroup({
  id,
  label,
  defaultOpen,
  children,
}: {
  id: string;
  label: string;
  defaultOpen: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const bodyId = useId();
  return (
    <section aria-labelledby={`group-${id}`} className="max-sm:border-b max-sm:border-border sm:mt-8">
      <h3 id={`group-${id}`} className="hidden font-semibold sm:block">
        {label}
      </h3>
      <h3 className="sm:hidden">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={() => setOpen((current) => !current)}
          className="flex w-full items-center justify-between gap-4 py-4 text-left font-semibold"
        >
          {label}
          <ChevronDown
            className={cn("size-5 shrink-0 transition-transform duration-200", open && "rotate-180")}
            strokeWidth={2.25}
            aria-hidden="true"
          />
        </button>
      </h3>
      <div id={bodyId} className={cn("max-sm:pb-6", !open && "max-sm:hidden")}>
        {children}
      </div>
    </section>
  );
}
