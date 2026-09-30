"use client";

import type { CountryShelf } from "@/lib/catalog/countries";
import type { Product } from "@/lib/catalog/types";
import { useI18n } from "@/lib/i18n/provider";
import { ImageStrip } from "./image-strip";

/** 国家入口卡片：这个国家几个品牌的产品图并排，下面写国家名、在售几款和品牌名，照排行卡片的样子。 */
export function CountryCard({ country, showcase }: { country: CountryShelf; showcase: readonly Product[] }) {
  const i18n = useI18n();
  return (
    <article className="group relative">
      <ImageStrip products={showcase} sizes="(min-width: 1024px) 120px, 30vw" />
      <h3 className="mt-3 text-[15px] leading-5 font-medium">
        <a href={country.href} className="after:absolute after:inset-0 after:rounded-xl">
          {country.name}
        </a>
      </h3>
      <p className="truncate text-[15px] leading-5 text-muted-foreground">
        {i18n.t("country.card", { count: country.count, brands: country.brands.join(", ") })}
      </p>
    </article>
  );
}
