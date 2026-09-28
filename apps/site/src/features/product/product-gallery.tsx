"use client";

import { Expand, X } from "lucide-react";
import { ProductTile } from "@/components/catalog/product-tile";
import { Dialog, DialogClose, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import type { Product } from "@/lib/catalog/types";

/** 产品大图，照 Airbnb 房源页的首图；点开看大图（功能 6.2）。没有图时不占位。 */
export function ProductGallery({ product, name }: { product: Product; name: string }) {
  if (product.image === null) return null;
  return (
    <Dialog>
      <DialogTrigger asChild>
        <button
          type="button"
          aria-label={`View a larger photo of the ${name}`}
          className="group relative block w-full overflow-hidden rounded-xl"
        >
          <ProductTile
            image={product.image}
            fit="contain"
            priority
            sizes="(min-width: 1168px) 1120px, 100vw"
            className="h-[min(88vw,440px)] w-full"
            imageClassName="p-[6%] transition-transform duration-500 ease-out motion-safe:group-hover:scale-[1.02]"
          />
          <span className="absolute right-4 bottom-4 flex items-center gap-2 rounded-lg border border-foreground/80 bg-card px-3 py-1.5 text-sm font-semibold text-card-foreground shadow-sm">
            <Expand className="size-4" strokeWidth={2.25} aria-hidden="true" />
            View photo
          </span>
        </button>
      </DialogTrigger>
      <DialogContent
        showCloseButton={false}
        className="h-dvh max-h-dvh w-full max-w-full rounded-none bg-background p-0 sm:max-w-full"
      >
        <DialogTitle className="sr-only">{name}</DialogTitle>
        <DialogClose asChild>
          <button
            type="button"
            aria-label="Close photo"
            className="absolute top-4 left-4 z-10 flex items-center gap-2 rounded-full px-3 py-2 text-sm font-semibold transition-colors hover:bg-muted"
          >
            <X className="size-4" strokeWidth={2.5} aria-hidden="true" />
            Close
          </button>
        </DialogClose>
        <div className="grid h-full place-items-center p-6 pt-16">
          <ProductTile
            image={product.image}
            fit="contain"
            sizes="100vw"
            className="aspect-square h-auto max-h-full w-full max-w-[min(90vw,80dvh)] rounded-xl"
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}
