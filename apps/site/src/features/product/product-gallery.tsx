"use client";

import { ChevronLeft, ChevronRight, Expand, X } from "lucide-react";
import { useRef, useState, type KeyboardEvent, type TouchEvent } from "react";
import { ProductTile } from "@/components/catalog/product-tile";
import { Dialog, DialogClose, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { photoAlt, productImages, stepIndex } from "@/lib/catalog/gallery";
import type { Product } from "@/lib/catalog/types";
import { useI18n } from "@/lib/i18n/provider";
import { cn } from "@/lib/utils";

/** 手指横着划过 40 像素以上、而且横向比纵向明显长，算翻一页；竖着划是在滚动页面。 */
function useSwipe(onSwipe: (delta: 1 | -1) => void) {
  const start = useRef<{ x: number; y: number } | null>(null);
  return {
    onTouchStart(event: TouchEvent) {
      const touch = event.touches[0];
      start.current = touch ? { x: touch.clientX, y: touch.clientY } : null;
    },
    onTouchEnd(event: TouchEvent) {
      const touch = event.changedTouches[0];
      const from = start.current;
      start.current = null;
      if (!touch || !from) return;
      const dx = touch.clientX - from.x;
      const dy = touch.clientY - from.y;
      if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.5) onSwipe(dx < 0 ? 1 : -1);
    },
  };
}

function ArrowButton({
  direction,
  label,
  onClick,
  className,
}: {
  direction: "previous" | "next";
  label: string;
  onClick: () => void;
  className?: string;
}) {
  const Icon = direction === "previous" ? ChevronLeft : ChevronRight;
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className={cn(
        "absolute top-1/2 z-10 grid size-9 -translate-y-1/2 place-items-center rounded-full border border-foreground/10 bg-card text-card-foreground shadow-[0_1px_4px_rgb(0_0_0/0.18)] transition hover:scale-105",
        className,
      )}
    >
      <Icon className="size-5" strokeWidth={2.25} aria-hidden="true" />
    </button>
  );
}

function Counter({ index, count, className }: { index: number; count: number; className?: string }) {
  return (
    <span
      className={cn(
        "pointer-events-none absolute rounded-lg bg-card/90 px-2.5 py-1 text-sm font-semibold text-card-foreground tabular-nums",
        className,
      )}
    >
      {index + 1} / {count}
    </span>
  );
}

/**
 * 产品图（功能 6.2），照 Airbnb 房源页的首图：一张大图，点开看大图；库里有多张时左右切（按钮、手指划、键盘），
 * 图下面一排小图可以直接跳。没有图时不占位。
 */
export function ProductGallery({ product, name }: { product: Product; name: string }) {
  const i18n = useI18n();
  const images = productImages(product);
  const count = images.length;
  const [index, setIndex] = useState(0);
  const [open, setOpen] = useState(false);
  const go = (delta: number) => setIndex((value) => stepIndex(value, delta, count));
  const swipe = useSwipe(go);
  if (count === 0) return null;

  const current = images[Math.min(index, count - 1)]!;
  const alt = photoAlt(i18n, current, name, index, count);
  const labels = { previous: i18n.t("product.previousPhoto"), next: i18n.t("product.nextPhoto") };
  const onKeyDown = (event: KeyboardEvent) => {
    if (count < 2) return;
    if (event.key === "ArrowRight") go(1);
    if (event.key === "ArrowLeft") go(-1);
  };

  return (
    <div>
      <div className="relative" {...swipe}>
        <button
          type="button"
          aria-label={i18n.t("product.viewLarger", { name })}
          onClick={() => setOpen(true)}
          className="group relative block w-full overflow-hidden rounded-xl"
        >
          <ProductTile
            image={current}
            alt={alt}
            fit="contain"
            priority={index === 0}
            sizes="(min-width: 1168px) 1120px, 100vw"
            className="h-[min(88vw,440px)] w-full"
            imageClassName="p-[6%] transition-transform duration-500 ease-out motion-safe:group-hover:scale-[1.02]"
          />
          <span className="absolute right-4 bottom-4 flex items-center gap-2 rounded-lg border border-foreground/80 bg-card px-3 py-1.5 text-sm font-semibold text-card-foreground shadow-sm">
            <Expand className="size-4" strokeWidth={2.25} aria-hidden="true" />
            {count > 1 ? i18n.t("product.viewPhotos", { count }) : i18n.t("product.viewPhoto")}
          </span>
        </button>
        {count > 1 ? (
          <>
            <ArrowButton direction="previous" label={labels.previous} onClick={() => go(-1)} className="left-3" />
            <ArrowButton direction="next" label={labels.next} onClick={() => go(1)} className="right-3" />
            <Counter index={index} count={count} className="bottom-4 left-4" />
          </>
        ) : null}
      </div>
      {count > 1 ? (
        <ul className="mt-3 flex gap-2 overflow-x-auto pb-1">
          {images.map((image, position) => (
            <li key={image.src} className="shrink-0">
              <button
                type="button"
                aria-label={i18n.t("product.showPhoto", { number: position + 1 })}
                aria-current={position === index}
                onClick={() => setIndex(position)}
                className={cn(
                  "block rounded-lg transition",
                  position === index ? "ring-2 ring-foreground" : "opacity-70 hover:opacity-100",
                )}
              >
                <ProductTile
                  image={image}
                  alt=""
                  fit="contain"
                  sizes="64px"
                  className="size-16 rounded-lg"
                  imageClassName="p-1"
                />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          showCloseButton={false}
          onKeyDown={onKeyDown}
          className="h-dvh max-h-dvh w-full max-w-full rounded-none bg-background p-0 sm:max-w-full"
        >
          <DialogTitle className="sr-only">{name}</DialogTitle>
          <DialogClose asChild>
            <button
              type="button"
              aria-label={i18n.t("product.closePhoto")}
              className="absolute top-4 left-4 z-10 flex items-center gap-2 rounded-full px-3 py-2 text-sm font-semibold transition-colors hover:bg-muted"
            >
              <X className="size-4" strokeWidth={2.5} aria-hidden="true" />
              {i18n.t("common.close")}
            </button>
          </DialogClose>
          <div className="relative grid h-full place-items-center p-6 pt-16" {...swipe}>
            <ProductTile
              image={current}
              alt={alt}
              fit="contain"
              sizes="100vw"
              className="aspect-square h-auto max-h-full w-full max-w-[min(90vw,80dvh)] rounded-xl"
            />
            {count > 1 ? (
              <>
                <ArrowButton direction="previous" label={labels.previous} onClick={() => go(-1)} className="left-4" />
                <ArrowButton direction="next" label={labels.next} onClick={() => go(1)} className="right-4" />
                <Counter index={index} count={count} className="top-5 right-5" />
              </>
            ) : null}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
