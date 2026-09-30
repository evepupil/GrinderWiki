"use client";

import type { ReactNode } from "react";
import { InlineSvg } from "@/components/site/inline-svg";
import { displaySpec } from "@/lib/catalog/display";
import { productHref, productName } from "@/lib/catalog/specs";
import { factLine } from "@/lib/catalog/summary";
import { superlativeLabel } from "@/lib/catalog/superlatives";
import type { Product } from "@/lib/catalog/types";
import { useI18n } from "@/lib/i18n/provider";
import { ProductTile } from "./product-tile";

export interface ProductCardProps {
  product: Product;
  /** 同类之最标签（是哪项参数的第一），放在图片左上角。 */
  badge?: string | undefined;
  /** 图片右上角的操作，例如加入对比。 */
  action?: ReactNode;
  /** 首屏卡片优先加载图片。 */
  priority?: boolean;
}

/**
 * 产品卡片，照 Airbnb 房源卡片的版式：
 * 方图 + 左上角标签 + 右上角操作；标题行右侧是最关键的一项数值（相当于评分，磨豆机是磨盘尺寸）；
 * 两行灰字写品牌、类型这些；最后一行加粗写一项数值（相当于价格，磨豆机是重量）。写哪几项来自站点包的 card。
 */
export function ProductCard({ product, badge, action, priority = false }: ProductCardProps) {
  const i18n = useI18n();
  const card = i18n.site.display.card;
  const headlineIcon = i18n.site.spec.icons.headline;
  const name = productName(product);
  const headline = displaySpec(i18n, card.headline, product.specs[card.headline]);
  const emphasis = displaySpec(i18n, card.emphasis, product.specs[card.emphasis]);
  const lines = card.lines.map((ids) => factLine(i18n, product, ids, "card", "short"));

  return (
    <article className="group relative">
      <div className="relative">
        <ProductTile
          image={product.image}
          sizes="(min-width: 1280px) 208px, (min-width: 1024px) 23vw, (min-width: 640px) 31vw, 46vw"
          priority={priority}
          alt={i18n.isDefaultLocale ? undefined : i18n.t("product.imageAlt", { name })}
          className="aspect-square rounded-xl"
          imageClassName="transition-transform duration-300 ease-out motion-safe:group-hover:scale-[1.04]"
        />
        {badge ? (
          <span className="absolute top-3 left-3 rounded-full bg-card px-2.5 py-1 text-xs font-semibold text-card-foreground shadow-[0_1px_4px_rgb(0_0_0/0.18)]">
            {superlativeLabel(i18n, badge)}
          </span>
        ) : null}
        {action ? <div className="absolute top-3 right-3 z-10">{action}</div> : null}
      </div>
      <div className="mt-3 text-[15px] leading-5">
        <div className="flex items-baseline justify-between gap-3">
          <h3 className="min-w-0 truncate font-medium">
            {/* 整张卡片可点，链接用伪元素铺满卡片。 */}
            <a
              href={productHref(i18n, product)}
              aria-label={name}
              className="after:absolute after:inset-0 after:rounded-xl"
            >
              {product.model}
            </a>
          </h3>
          {headline ? (
            <span className="flex shrink-0 items-center gap-1 tabular-nums">
              {headlineIcon ? <InlineSvg markup={headlineIcon} className="size-3" /> : null}
              {headline.text}
            </span>
          ) : null}
        </div>
        {lines.map((line, index) =>
          line !== "" ? (
            <p key={index} className="truncate text-muted-foreground">
              {line}
            </p>
          ) : null,
        )}
        {emphasis ? (
          <p className="mt-1.5 truncate tabular-nums">
            <span className="font-semibold">{emphasis.text}</span>
            {emphasis.metric ? (
              <>
                {" "}
                <span className="text-muted-foreground">({emphasis.metric})</span>
              </>
            ) : null}
          </p>
        ) : null}
      </div>
    </article>
  );
}
