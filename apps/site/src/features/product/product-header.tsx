import Link from "next/link";
import { Plus } from "lucide-react";
import { brandHref } from "@/lib/catalog/brands";
import { compareHref } from "@/lib/catalog/similar";
import type { Product } from "@/lib/catalog/types";
import { ShareButton } from "./share-button";

const STATUS_LABELS: Record<Product["availability"], string | null> = {
  available: null,
  discontinued: "Discontinued",
  unknown: "Availability unconfirmed",
};

/** 面包屑、型号标题、在售状态，以及分享和「和谁比」两个操作（功能 6.1、6.8、6.11）。 */
export function ProductHeader({ product, name }: { product: Product; name: string }) {
  const status = STATUS_LABELS[product.availability];
  return (
    <div className="pt-6">
      <nav aria-label="Breadcrumb" className="text-sm text-muted-foreground">
        <ol className="flex flex-wrap items-center gap-1.5">
          <li>
            <Link href="/" className="hover:text-foreground hover:underline">
              Grinders
            </Link>
          </li>
          <li aria-hidden="true">/</li>
          <li>
            <a href={brandHref(product.brand)} className="hover:text-foreground hover:underline">
              {product.brand}
            </a>
          </li>
          <li aria-hidden="true">/</li>
          <li aria-current="page" className="text-foreground">
            {product.model}
          </li>
        </ol>
      </nav>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-[26px] leading-tight font-semibold tracking-[-0.01em]">{name}</h1>
          {status ? (
            <span className="rounded-full border border-input px-2.5 py-0.5 text-xs font-semibold text-muted-foreground">
              {status}
            </span>
          ) : null}
        </div>
        <div className="-mr-3 flex items-center">
          <ShareButton title={name} />
          <a
            href={compareHref([product])}
            className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold underline underline-offset-2 transition-colors hover:bg-muted"
          >
            <Plus className="size-4" strokeWidth={2.5} aria-hidden="true" />
            Compare
          </a>
        </div>
      </div>
    </div>
  );
}
