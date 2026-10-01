import { ArrowUpRight } from "lucide-react";
import { MissingValue } from "@/components/catalog/missing-value";
import { InlineSvg } from "@/components/site/inline-svg";
import { displayInline, displaySpec } from "@/lib/catalog/display";
import { paramName } from "@/lib/catalog/parameters";
import { compareHref } from "@/lib/catalog/similar";
import { productVars } from "@/lib/catalog/summary";
import type { Product } from "@/lib/catalog/types";
import { missingState, valueState } from "@/lib/catalog/value-status";
import type { I18n } from "@/lib/i18n/translator";
import { cn } from "@/lib/utils";

/**
 * 参数卡最上面的大号数值：站点包 keyFacts.headline 那项（磨豆机是磨盘尺寸），后面跟一句说明
 * （phrases.headlineSuffix，例如 flat burrs）；这项没有时用 fallback 那项（磨豆机是重量）。
 */
function headline(i18n: I18n, product: Product): { value: string; suffix: string } | null {
  const facts = i18n.site.display.keyFacts;
  const main = displaySpec(i18n, facts.headline, product.specs[facts.headline]);
  if (main) {
    return { value: main.text, suffix: i18n.maybe("phrases.headlineSuffix", productVars(i18n, product)) ?? "" };
  }
  const fallback = displayInline(i18n, facts.fallback, product.specs[facts.fallback]);
  return fallback ? { value: fallback, suffix: "" } : null;
}

function manualUrl(i18n: I18n, product: Product): string | undefined {
  const key = i18n.site.display.keyFacts.manual;
  const spec = key === undefined ? undefined : product.specs[key];
  return spec?.kind === "text" && /^https?:\/\//.test(spec.value) ? spec.value : undefined;
}

/** 右侧吸顶的参数卡，照 Airbnb 房源页的预订卡：大号数值、四格关键参数、对比按钮和官方链接（功能 6.8、6.10）。 */
export function KeyFactsCard({ i18n, product }: { i18n: I18n; product: Product }) {
  const top = headline(i18n, product);
  const manual = manualUrl(i18n, product);
  const headlineIcon = i18n.site.spec.icons.headline;
  return (
    <div className="rounded-2xl border border-border bg-card p-6 shadow-float">
      {top ? (
        <p className="flex items-baseline gap-2">
          {headlineIcon ? <InlineSvg markup={headlineIcon} className="size-4 self-center" /> : null}
          <span className="text-[22px] font-semibold tabular-nums">{top.value}</span>
          <span className="text-muted-foreground">{top.suffix}</span>
        </p>
      ) : null}
      <dl className="mt-5 grid grid-cols-2 overflow-hidden rounded-xl border border-input">
        {i18n.site.display.keyFacts.cells.map((key, index) => {
          const value = displayInline(i18n, key, product.specs[key]);
          const state = valueState(i18n.site, product, key);
          return (
            <div
              key={key}
              className={cn(
                "min-w-0 px-3 py-2.5",
                index % 2 === 1 && "border-l border-input",
                index >= 2 && "border-t border-input",
              )}
            >
              <dt className="text-[10px] font-bold tracking-wide uppercase">{paramName(i18n, key)}</dt>
              <dd className="truncate text-sm">{value ?? <MissingValue i18n={i18n} state={missingState(state)} />}</dd>
            </div>
          );
        })}
      </dl>
      <a
        href={compareHref(i18n, [product])}
        className="mt-4 flex h-12 w-full items-center justify-center rounded-lg bg-brand text-base font-semibold text-brand-foreground transition hover:brightness-95"
      >
        {i18n.t("product.compareWithOthers")}
      </a>
      <div className="mt-4 flex flex-wrap justify-center gap-x-5 gap-y-1 text-sm">
        <a
          href={product.officialUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-1 underline underline-offset-2"
        >
          {i18n.t("product.officialPage")}
          <ArrowUpRight className="size-3.5" strokeWidth={2.25} aria-hidden="true" />
        </a>
        {manual ? (
          <a
            href={manual}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1 underline underline-offset-2"
          >
            {i18n.t("product.userManual")}
            <ArrowUpRight className="size-3.5" strokeWidth={2.25} aria-hidden="true" />
          </a>
        ) : null}
      </div>
    </div>
  );
}

/** 手机上参数卡收成底部固定条，照 Airbnb 手机房源页底部的预订条。 */
export function KeyFactsBar({ i18n, product, className }: { i18n: I18n; product: Product; className?: string }) {
  const top = headline(i18n, product);
  const secondaryKey = i18n.site.display.keyFacts.secondary;
  const secondary = displayInline(i18n, secondaryKey, product.specs[secondaryKey]);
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
          {secondary && top?.value !== secondary ? (
            <p className="truncate text-sm text-muted-foreground">{secondary}</p>
          ) : null}
        </div>
        <a
          href={compareHref(i18n, [product])}
          className="flex h-12 shrink-0 items-center rounded-lg bg-brand px-6 text-base font-semibold text-brand-foreground"
        >
          {i18n.t("product.compare")}
        </a>
      </div>
    </div>
  );
}
