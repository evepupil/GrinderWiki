import {
  Award,
  Backpack,
  CircleDot,
  Cone,
  Disc3,
  Infinity as InfinityIcon,
  ListOrdered,
  Scale,
  type LucideIcon,
} from "lucide-react";
import { BrandAvatar } from "@/components/catalog/brand-avatar";
import { CountryName } from "@/components/catalog/country-name";
import type { BrandInfo } from "@/lib/catalog/brands";
import { brandHref } from "@/lib/catalog/brands";
import { displayInline } from "@/lib/catalog/display";
import { parameterDef } from "@/lib/catalog/parameters";
import type { Highlight, HighlightKind } from "@/lib/catalog/summary";
import { SUPERLATIVE_RULES } from "@/lib/catalog/superlatives";
import type { Product } from "@/lib/catalog/types";

const ICONS: Record<HighlightKind, LucideIcon> = {
  burrs: CircleDot,
  "flat-burrs": Disc3,
  "conical-burrs": Cone,
  stepless: InfinityIcon,
  stepped: ListOrdered,
  scale: Scale,
  portable: Backpack,
};

/** 几条要点，照 Airbnb 房源页的图标加两行说明。 */
export function ProductHighlights({ highlights }: { highlights: readonly Highlight[] }) {
  if (highlights.length === 0) return null;
  return (
    <ul className="space-y-6">
      {highlights.map((item) => {
        const Icon = ICONS[item.kind];
        return (
          <li key={item.kind} className="flex gap-5">
            <Icon className="mt-0.5 size-6 shrink-0" strokeWidth={1.5} aria-hidden="true" />
            <div>
              <p className="font-semibold">{item.title}</p>
              <p className="text-sm text-muted-foreground">{item.text}</p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

const SUPERLATIVE_TEXT: Record<string, (count: number) => string> = {
  "Largest burrs": (n) => `The biggest burr set of the ${n} grinders we list.`,
  Lightest: (n) => `The lightest of the ${n} grinders we list.`,
  "Biggest hopper": (n) => `Holds the most beans of the ${n} grinders we list.`,
  "Fastest grind": (n) => `The fastest stated grind speed of the ${n} grinders we list.`,
};

/** 同类之最（功能 10.2），照 Airbnb 的「Guest favorite」框：左边称号，右边那项数值。 */
export function SuperlativeBox({
  badge,
  product,
  population,
}: {
  badge: string;
  product: Product;
  population: number;
}) {
  const rule = SUPERLATIVE_RULES.find((r) => r.label === badge);
  const value = rule ? displayInline(parameterDef(rule.key)!, product.specs[rule.key]) : null;
  const label = rule ? parameterDef(rule.key)?.label.toLowerCase() : undefined;
  return (
    <div className="mt-6 flex items-center gap-5 rounded-xl border border-input px-6 py-5">
      <Award className="size-8 shrink-0" strokeWidth={1.25} aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="text-lg font-semibold">{badge}</p>
        <p className="text-sm text-muted-foreground">{SUPERLATIVE_TEXT[badge]?.(population) ?? ""}</p>
      </div>
      {value ? (
        <div className="shrink-0 border-l border-input pl-5 text-center">
          <p className="text-lg font-semibold tabular-nums">{value}</p>
          <p className="text-xs text-muted-foreground">{label}</p>
        </div>
      ) : null}
    </div>
  );
}

/** 品牌一行，照 Airbnb 的房东一行：圆形首字母、品牌名、本站有几款、官网（功能 6.10、11.2）。 */
export function BrandRow({
  product,
  brand,
  count,
  countryLinked,
}: {
  product: Product;
  brand: BrandInfo | undefined;
  count: number;
  /** 品牌所在国家有国家页时，国家名链过去。 */
  countryLinked: boolean;
}) {
  const site = brand?.site ?? new URL(product.officialUrl).origin;
  const host = brand?.host ?? new URL(product.officialUrl).hostname.replace(/^www\./, "");
  const country = brand?.country ?? null;
  return (
    <div className="flex items-center gap-4">
      <BrandAvatar name={product.brand} icon={brand?.icon ?? null} />
      <div className="min-w-0">
        <p className="font-semibold">
          Made by{" "}
          <a href={brandHref(product.brand)} className="underline underline-offset-2">
            {product.brand}
          </a>
        </p>
        <p className="text-sm text-muted-foreground">
          {country !== null ? (
            <>
              <CountryName code={country} linked={countryLinked} /> ·{" "}
            </>
          ) : null}
          {count} {count === 1 ? "grinder" : "grinders"} here ·{" "}
          <a href={site} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
            {host}
          </a>
        </p>
      </div>
    </div>
  );
}
