"use client";

import { ArrowUpRight } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { sourceMeta, type CitationMark, type NumberedSource } from "@/lib/catalog/sources";
import { useI18n } from "@/lib/i18n/provider";

/**
 * 参数值旁的来源角标（功能 6.4、8.10）：像论文脚注的小编号，点开是来源网页、核查日期和原文摘录。
 * 同一个来源在一个值上只出一个号。
 */
export function SourceMarks({
  marks,
  sources,
}: {
  marks: readonly CitationMark[];
  sources: readonly NumberedSource[];
}) {
  const i18n = useI18n();
  const unique = marks.filter((mark, index) => marks.findIndex((m) => m.number === mark.number) === index);
  if (unique.length === 0) return null;
  return (
    <span className="ml-1 inline-flex gap-0.5 align-super">
      {unique.map((mark) => {
        const source = sources.find((s) => s.number === mark.number);
        if (source === undefined) return null;
        return (
          <Popover key={mark.number}>
            <PopoverTrigger
              aria-label={i18n.t("sources.mark", { number: String(mark.number), title: source.title })}
              className="inline-grid h-4 min-w-4 place-items-center rounded-full bg-muted px-1 text-[10px] leading-none font-semibold text-muted-foreground tabular-nums transition-colors hover:bg-foreground hover:text-background data-[state=open]:bg-foreground data-[state=open]:text-background"
            >
              {mark.number}
            </PopoverTrigger>
            <PopoverContent align="start" sideOffset={8} className="w-80 rounded-2xl p-4 shadow-float">
              <p className="text-xs font-semibold text-muted-foreground">
                {i18n.t("sources.heading", { number: String(mark.number) })}
              </p>
              <a
                href={source.url}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-1 flex items-start gap-1 font-semibold underline-offset-2 hover:underline"
              >
                <span className="min-w-0">{source.title}</span>
                <ArrowUpRight className="mt-0.5 size-4 shrink-0" strokeWidth={2.25} aria-hidden="true" />
              </a>
              <p className="text-sm text-muted-foreground">{sourceMeta(i18n, source)}</p>
              {mark.quote !== "" ? (
                <blockquote className="mt-3 border-l-2 border-input pl-3 text-sm leading-relaxed">
                  “{mark.quote}”
                </blockquote>
              ) : null}
            </PopoverContent>
          </Popover>
        );
      })}
    </span>
  );
}
