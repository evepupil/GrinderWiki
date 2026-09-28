"use client";

import Image from "next/image";
import { X } from "lucide-react";
import { productName } from "@/lib/catalog/specs";
import type { Product } from "@/lib/catalog/types";

/** 最多并排比 4 款（功能 8.1）。 */
export const MAX_COMPARE = 4;

/** 勾了产品后浮在底部的对比条（功能 7.17）。 */
export function CompareBar({
  items,
  onRemove,
  onClear,
}: {
  items: readonly Product[];
  onRemove: (slug: string) => void;
  onClear: () => void;
}) {
  if (items.length === 0) return null;
  const href = `/compare/?items=${items.map((p) => p.slug).join(",")}`;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-40 flex justify-center px-4 md:bottom-6">
      <div
        role="region"
        aria-label="Comparison"
        className="pointer-events-auto flex animate-in items-center gap-3 rounded-full border border-border bg-card p-2 shadow-float fade-in slide-in-from-bottom-4"
      >
        <ul className="flex -space-x-2">
          {items.map((product) => (
            <li key={product.slug}>
              <button
                type="button"
                onClick={() => onRemove(product.slug)}
                aria-label={`Remove ${productName(product)} from comparison`}
                className="group/thumb relative grid size-10 place-items-center overflow-hidden rounded-full border-2 border-card bg-tile"
              >
                {product.image ? (
                  <Image
                    src={product.image.src}
                    alt=""
                    width={40}
                    height={40}
                    className="size-full object-contain p-0.5 mix-blend-multiply"
                  />
                ) : null}
                <span className="absolute inset-0 hidden place-items-center bg-foreground/70 text-background group-hover/thumb:grid">
                  <X className="size-4" strokeWidth={2.5} aria-hidden="true" />
                </span>
              </button>
            </li>
          ))}
        </ul>
        <p className="hidden text-sm font-medium sm:block">
          {items.length === 1 ? "Add one more to compare" : `${items.length} grinders selected`}
        </p>
        {items.length >= 2 ? (
          <a
            href={href}
            className="inline-flex h-10 items-center rounded-full bg-foreground px-5 text-sm font-semibold text-background transition-opacity hover:opacity-90"
          >
            Compare
          </a>
        ) : (
          <span
            aria-disabled="true"
            className="inline-flex h-10 items-center rounded-full bg-muted px-5 text-sm font-semibold text-muted-foreground"
          >
            Compare
          </span>
        )}
        <button
          type="button"
          onClick={onClear}
          aria-label="Clear comparison"
          className="grid size-8 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <X className="size-4" strokeWidth={2.5} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
