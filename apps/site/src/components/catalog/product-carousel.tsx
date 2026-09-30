"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useI18n } from "@/lib/i18n/provider";

interface ProductCarouselProps<T> {
  title: string;
  items: readonly T[];
  getKey: (item: T) => string;
  renderItem: (item: T, index: number) => ReactNode;
  /** 点标题进入这一组的完整列表；不传时标题只是文字。 */
  onSeeAll?: () => void;
}

/** 一组横向滑动的卡片，标题在左、左右翻页按钮在右，照 Airbnb 首页的分组。 */
export function ProductCarousel<T>({ title, items, getKey, renderItem, onSeeAll }: ProductCarouselProps<T>) {
  const i18n = useI18n();
  const headingId = useId();
  const trackRef = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ atStart: true, atEnd: false });

  useEffect(() => {
    const track = trackRef.current;
    if (track === null) return;
    const update = () =>
      setEdges({
        atStart: track.scrollLeft <= 4,
        atEnd: track.scrollLeft + track.clientWidth >= track.scrollWidth - 4,
      });
    // 尺寸观察器登记后会先回调一次，初始状态由它算出。
    const observer = new ResizeObserver(update);
    observer.observe(track);
    track.addEventListener("scroll", update, { passive: true });
    return () => {
      observer.disconnect();
      track.removeEventListener("scroll", update);
    };
  }, []);

  function page(direction: 1 | -1) {
    const track = trackRef.current;
    if (track === null) return;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    track.scrollBy({ left: direction * track.clientWidth, behavior: reduceMotion ? "auto" : "smooth" });
  }

  return (
    <section aria-labelledby={headingId} className="mx-auto max-w-[1168px] px-5 pt-8 md:px-6 md:pt-10">
      <div className="mb-4 flex items-center justify-between gap-4">
        <h2 id={headingId} className="text-xl font-semibold tracking-[-0.01em] md:text-[22px]">
          {onSeeAll ? (
            <button type="button" onClick={onSeeAll} className="group inline-flex items-center gap-1 rounded-md">
              {title}
              <ChevronRight
                className="size-5 transition-transform duration-200 motion-safe:group-hover:translate-x-0.5"
                strokeWidth={2.5}
                aria-hidden="true"
              />
            </button>
          ) : (
            title
          )}
        </h2>
        <div className="hidden items-center gap-2 md:flex">
          <PageButton label={i18n.t("catalog.previous", { title })} disabled={edges.atStart} onClick={() => page(-1)}>
            <ChevronLeft className="size-4" strokeWidth={2.5} aria-hidden="true" />
          </PageButton>
          <PageButton label={i18n.t("catalog.next", { title })} disabled={edges.atEnd} onClick={() => page(1)}>
            <ChevronRight className="size-4" strokeWidth={2.5} aria-hidden="true" />
          </PageButton>
        </div>
      </div>
      <div
        ref={trackRef}
        className="no-scrollbar -mx-5 flex snap-x snap-mandatory scroll-px-5 gap-4 overflow-x-auto px-5 pb-1 md:mx-0 md:scroll-px-0 md:gap-5 md:px-0"
      >
        {items.map((item, index) => (
          <div
            key={getKey(item)}
            className="w-[46%] shrink-0 snap-start sm:w-[31%] lg:w-[calc((100%-3*1.25rem)/4)] xl:w-[calc((100%-4*1.25rem)/5)]"
          >
            {renderItem(item, index)}
          </div>
        ))}
      </div>
    </section>
  );
}

function PageButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="grid size-8 place-items-center rounded-full border border-input bg-card text-foreground transition-shadow hover:shadow-md disabled:cursor-not-allowed disabled:opacity-40 disabled:shadow-none"
    >
      {children}
    </button>
  );
}
