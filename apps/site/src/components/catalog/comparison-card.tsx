"use client";

import { displaySpec } from "@/lib/catalog/display";
import { compareHref } from "@/lib/catalog/similar";
import { productName } from "@/lib/catalog/specs";
import type { Product } from "@/lib/catalog/types";
import { useI18n } from "@/lib/i18n/provider";
import { ProductTile } from "./product-tile";

/**
 * 热门对比组合（功能 8.9）：两款并排的图块，下面写「A vs B」和卡片标题那项数值的差别
 * （磨豆机是磨盘尺寸），点开进对比页。
 */
export function ComparisonCard({ pair }: { pair: readonly [Product, Product] }) {
  const i18n = useI18n();
  const [a, b] = pair;
  const key = i18n.site.display.card.headline;
  const valueA = displaySpec(i18n, key, a.specs[key]);
  const valueB = displaySpec(i18n, key, b.specs[key]);
  const caption =
    valueA && valueB
      ? (i18n.maybe("phrases.comparison", { a: valueA.text, b: valueB.text }) ??
        i18n.t("compare.caption", { a: valueA.text, b: valueB.text }))
      : null;
  return (
    <article className="group relative">
      <div className="grid grid-cols-2 gap-0.5 overflow-hidden rounded-xl">
        {[a, b].map((product) => (
          <ProductTile
            key={product.slug}
            image={product.image}
            alt=""
            sizes="(min-width: 1024px) 180px, 45vw"
            className="aspect-square"
            imageClassName="transition-transform duration-300 ease-out motion-safe:group-hover:scale-[1.04]"
          />
        ))}
      </div>
      <h3 className="mt-3 text-[15px] leading-5 font-medium">
        <a href={compareHref(i18n, pair)} className="after:absolute after:inset-0 after:rounded-xl">
          {i18n.t("compare.caption", { a: productName(a), b: productName(b) })}
        </a>
      </h3>
      {caption ? <p className="text-[15px] leading-5 text-muted-foreground tabular-nums">{caption}</p> : null}
    </article>
  );
}
