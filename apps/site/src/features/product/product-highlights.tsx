import { Award } from "lucide-react";
import { BrandAvatar } from "@/components/catalog/brand-avatar";
import { CountryName } from "@/components/catalog/country-name";
import { SiteIcon } from "@/components/site/site-icon";
import { brandHref, type BrandInfo } from "@/lib/catalog/brands";
import { displayInline } from "@/lib/catalog/display";
import { paramName } from "@/lib/catalog/parameters";
import type { Highlight } from "@/lib/catalog/summary";
import { superlativeLabel } from "@/lib/catalog/superlatives";
import type { Product } from "@/lib/catalog/types";
import { rich } from "@/lib/i18n/rich";
import type { I18n } from "@/lib/i18n/translator";

/** 几条要点，照 Airbnb 房源页的图标加两行说明。 */
export function ProductHighlights({ highlights }: { highlights: readonly Highlight[] }) {
  if (highlights.length === 0) return null;
  return (
    <ul className="space-y-6">
      {highlights.map((item) => (
        <li key={item.id} className="flex gap-5">
          <SiteIcon name={item.icon} className="mt-0.5 size-6 shrink-0" />
          <div>
            <p className="font-semibold">{item.title}</p>
            <p className="text-sm text-muted-foreground">{item.text}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}

/** 同类之最（功能 10.2），照 Airbnb 的「Guest favorite」框：左边称号，右边那项数值。 */
export function SuperlativeBox({
  i18n,
  badge,
  product,
  population,
}: {
  i18n: I18n;
  /** 是哪项参数的第一。 */
  badge: string;
  product: Product;
  population: number;
}) {
  const value = displayInline(i18n, badge, product.specs[badge]);
  return (
    <div className="mt-6 flex items-center gap-5 rounded-xl border border-input px-6 py-5">
      <Award className="size-8 shrink-0" strokeWidth={1.25} aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="text-lg font-semibold">{superlativeLabel(i18n, badge)}</p>
        <p className="text-sm text-muted-foreground">
          {i18n.t(["superlatives", badge, "text"], { count: population })}
        </p>
      </div>
      {value ? (
        <div className="shrink-0 border-l border-input pl-5 text-center">
          <p className="text-lg font-semibold tabular-nums">{value}</p>
          <p className="text-xs text-muted-foreground">{i18n.lower(paramName(i18n, badge))}</p>
        </div>
      ) : null}
    </div>
  );
}

/** 品牌一行，照 Airbnb 的房东一行：品牌圆标、品牌名、本站有几款、官网（功能 6.10、11.2）。 */
export function BrandRow({
  i18n,
  product,
  brand,
  count,
  countryLinked,
}: {
  i18n: I18n;
  product: Product;
  brand: BrandInfo | undefined;
  count: number;
  /** 品牌所在国家有国家页时，国家名链过去。 */
  countryLinked: boolean;
}) {
  const site = brand?.site ?? new URL(product.officialUrl).origin;
  const host = brand?.host ?? new URL(product.officialUrl).hostname.replace(/^www\./, "");
  const country = brand?.country ?? null;
  const madeBy = rich(
    i18n,
    "product.madeBy",
    { brand: product.brand },
    {
      link: (content) => (
        <a href={brandHref(i18n, product.brand)} className="underline underline-offset-2">
          {content}
        </a>
      ),
    },
  );
  return (
    <div className="flex items-center gap-4">
      <BrandAvatar name={product.brand} icon={brand?.icon ?? null} />
      <div className="min-w-0">
        <p className="font-semibold">{madeBy}</p>
        <p className="text-sm text-muted-foreground">
          {country !== null ? (
            <>
              <CountryName i18n={i18n} code={country} linked={countryLinked} /> ·{" "}
            </>
          ) : null}
          {i18n.t("product.brandCount", { count })} ·{" "}
          <a href={site} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
            {host}
          </a>
        </p>
      </div>
    </div>
  );
}
