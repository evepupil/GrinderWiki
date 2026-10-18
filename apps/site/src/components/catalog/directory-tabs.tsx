"use client";

import { ChevronDown } from "lucide-react";
import { useId, useState, type KeyboardEvent, type ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface DirectoryPanel {
  readonly id: string;
  readonly label: string;
  /** 链接清单：服务端写好的 <li><a><span>名称</span><span>参数</span></a></li>。 */
  readonly items: ReactNode;
  readonly count: number;
}

// 收起时各宽度显示几条，照 Airbnb：手机 2 列 4 行、平板 3 列和 4 列 3 行、电脑 6 列 3 行，最后一格留给「Show more」。
// 改这里的数字要同时改下面 LIST 里 nth-child 的数字（Tailwind 只认写死在代码里的样式名）。
const SHOWN = { base: 7, sm: 8, md: 11, lg: 17 } as const;

// 每条链接的样式都写在清单上，每条 <li> 只剩最少的标记：全部产品都写进首页，标记越短网页越小。
const LIST = cn(
  "group grid grid-cols-2 gap-x-2 gap-y-6 pt-8 text-sm leading-[18px] sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6",
  "[&>li]:min-w-0 [&_a]:block [&_a]:rounded-sm [&_span]:block [&_span]:truncate",
  "[&_a>span:first-child]:font-medium [&_a>span:last-child]:text-muted-foreground",
  "[&_a:hover>span:first-child]:underline [&_a:hover>span:first-child]:underline-offset-2",
  "data-[state=closed]:max-sm:[&>li:nth-child(n+8):not(:last-child)]:hidden",
  "data-[state=closed]:sm:max-md:[&>li:nth-child(n+9):not(:last-child)]:hidden",
  "data-[state=closed]:md:max-lg:[&>li:nth-child(n+12):not(:last-child)]:hidden",
  "data-[state=closed]:lg:[&>li:nth-child(n+18):not(:last-child)]:hidden",
);

/** 「Show more」那一格：全部放得下的宽度上不显示；哪个宽度都放得下就不要这一格。 */
function moreClass(count: number): string | null {
  if (count <= SHOWN.base) return null;
  if (count <= SHOWN.sm) return "sm:hidden";
  if (count <= SHOWN.md) return "md:hidden";
  if (count <= SHOWN.lg) return "lg:hidden";
  return "";
}

/**
 * 首页最底下全部产品清单的标签和「Show more」，照 Airbnb 首页底部的链接清单。
 * 全部标签的链接都在网页里（没选中的标签用 hidden 藏起来），搜索引擎能看到每一条；收起和展开只靠
 * 清单上的 data-state 切换样式。
 */
export function DirectoryTabs({ panels, showMore }: { panels: readonly DirectoryPanel[]; showMore: string }) {
  const baseId = useId();
  const [active, setActive] = useState(0);
  const [expanded, setExpanded] = useState(false);
  const select = (index: number) => {
    setActive(index);
    setExpanded(false);
  };
  /** 左右键在标签之间移动并选中，从当前有焦点的那个标签算起。 */
  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    event.preventDefault();
    const next = (index + (event.key === "ArrowRight" ? 1 : -1) + panels.length) % panels.length;
    select(next);
    document.getElementById(`${baseId}-tab-${String(next)}`)?.focus();
  };
  const tabbed = panels.length > 1;
  return (
    <>
      {tabbed ? (
        <div
          role="tablist"
          className="-mx-5 flex gap-8 overflow-x-auto border-b border-border px-5 [scrollbar-width:none] md:mx-0 md:px-0"
        >
          {panels.map((panel, index) => (
            <button
              key={panel.id}
              id={`${baseId}-tab-${String(index)}`}
              type="button"
              role="tab"
              aria-selected={index === active}
              aria-controls={`${baseId}-panel-${String(index)}`}
              tabIndex={index === active ? 0 : -1}
              onClick={() => {
                select(index);
              }}
              onKeyDown={(event) => {
                onKeyDown(event, index);
              }}
              className={cn(
                "relative shrink-0 whitespace-nowrap py-[11px] text-sm leading-[18px] font-medium transition-colors duration-200",
                index === active
                  ? "text-foreground after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:bg-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {panel.label}
            </button>
          ))}
        </div>
      ) : null}
      {panels.map((panel, index) => {
        const more = moreClass(panel.count);
        return (
          <ul
            key={panel.id}
            id={`${baseId}-panel-${String(index)}`}
            role={tabbed ? "tabpanel" : undefined}
            aria-labelledby={tabbed ? `${baseId}-tab-${String(index)}` : undefined}
            hidden={index !== active}
            data-state={expanded ? "open" : "closed"}
            className={LIST}
          >
            {panel.items}
            {more !== null && !expanded ? (
              <li className={more}>
                <button
                  type="button"
                  onClick={() => {
                    setExpanded(true);
                  }}
                  className="inline-flex items-center gap-1 rounded-sm text-sm leading-[18px] font-medium text-foreground hover:underline hover:underline-offset-2"
                >
                  {showMore}
                  <ChevronDown className="size-4" strokeWidth={2.5} aria-hidden="true" />
                </button>
              </li>
            ) : null}
          </ul>
        );
      })}
    </>
  );
}
