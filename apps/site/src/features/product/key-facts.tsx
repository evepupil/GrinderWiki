import { ArrowUpRight } from "lucide-react";
import { BurrDot } from "@/components/brand/burr-mark";
import { displayInline, displaySpec } from "@/lib/catalog/display";
import { parameterDef } from "@/lib/catalog/parameters";
import { compareHref } from "@/lib/catalog/similar";
import { enumValue } from "@/lib/catalog/specs";
import type { Product } from "@/lib/catalog/types";
import { cn } from "@/lib/utils";

const FACT_KEYS = [
  ["grinder_type", "Type"],
  ["adjustment", "Adjustment"],
  ["weight", "Weight"],
  ["capacity", "Hopper"],
] as const;

function headline(product: Product): { value: string; suffix: string } | null {
  const burr = displaySpec(parameterDef("burr_diameter")!, product.specs.burr_diameter);
  if (burr) {
    const shape = enumValue(product, "burr_shape");
    return { value: burr.text, suffix: shape ? `${shape} burrs` : "burrs" };
  }
  const weight = displayInline(parameterDef("weight")!, product.specs.weight);
  return weight ? { value: weight, suffix: "" } : null;
}

function manualUrl(product: Product): string | undefined {
  const spec = product.specs.manual_url;
  return spec?.kind === "text" && /^https?:\/\//.test(spec.value) ? spec.value : undefined;
}

/** 右侧吸顶的参数卡，照 Airbnb 房源页的预订卡：大号的磨盘尺寸、四格关键参数、对比按钮和官方链接（功能 6.8、6.10）。 */
export function KeyFactsCard({ product }: { product: Product }) {
  const top = headline(product);
  const manual = manualUrl(product);
  return (
    <div className="rounded-2xl border border-border bg-card p-6 shadow-float">
      {top ? (
        <p className="flex items-baseline gap-2">
          <BurrDot className="size-4 self-center" />
          <span className="text-[22px] font-semibold tabular-nums">{top.value}</span>
          <span className="text-muted-foreground">{top.suffix}</span>
        </p>
      ) : null}
      <dl className="mt-5 grid grid-cols-2 overflow-hidden rounded-xl border border-input">
        {FACT_KEYS.map(([key, label], index) => {
          const value = displayInline(parameterDef(key)!, product.specs[key]);
          return (
            <div
              key={key}
              className={cn(
                "min-w-0 px-3 py-2.5",
                index % 2 === 1 && "border-l border-input",
                index >= 2 && "border-t border-input",
              )}
            >
              <dt className="text-[10px] font-bold tracking-wide uppercase">{label}</dt>
              <dd className={cn("truncate text-sm", value === null && "text-muted-foreground")}>{value ?? "—"}</dd>
            </div>
          );
        })}
      </dl>
      <a
        href={compareHref([product])}
        className="mt-4 flex h-12 w-full items-center justify-center rounded-lg bg-brand text-base font-semibold text-brand-foreground transition hover:brightness-95"
      >
        Compare with others
      </a>
      <div className="mt-4 flex flex-wrap justify-center gap-x-5 gap-y-1 text-sm">
        <a
          href={product.officialUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-1 underline underline-offset-2"
        >
          Official page
          <ArrowUpRight className="size-3.5" strokeWidth={2.25} aria-hidden="true" />
        </a>
        {manual ? (
          <a
            href={manual}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1 underline underline-offset-2"
          >
            User manual
            <ArrowUpRight className="size-3.5" strokeWidth={2.25} aria-hidden="true" />
          </a>
        ) : null}
      </div>
    </div>
  );
}

/** 手机上参数卡收成底部固定条，照 Airbnb 手机房源页底部的预订条。 */
export function KeyFactsBar({ product, className }: { product: Product; className?: string }) {
  const top = headline(product);
  const weight = displayInline(parameterDef("weight")!, product.specs.weight);
  return (
    <div className={cn("fixed inset-x-0 bottom-0 z-30 border-t border-border bg-card", className)}>
      <div className="mx-auto flex max-w-[1168px] items-center justify-between gap-4 px-5 py-3 md:px-6">
        <div className="min-w-0">
          {top ? (
            <p className="truncate">
              <span className="font-semibold tabular-nums">{top.value}</span>{" "}
              <span className="text-muted-foreground">{top.suffix}</span>
            </p>
          ) : null}
          {weight && top?.value !== weight ? <p className="truncate text-sm text-muted-foreground">{weight}</p> : null}
        </div>
        <a
          href={compareHref([product])}
          className="flex h-12 shrink-0 items-center rounded-lg bg-brand px-6 text-base font-semibold text-brand-foreground"
        >
          Compare
        </a>
      </div>
    </div>
  );
}
