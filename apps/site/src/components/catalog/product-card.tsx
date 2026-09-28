import type { ReactNode } from "react";
import { BurrDot } from "@/components/brand/burr-mark";
import { formatBurr, formatWeight } from "@/lib/catalog/format";
import { ADJUSTMENT_LABELS, BURR_SHAPE_LABELS, GRINDER_TYPE_LABELS, labelOf } from "@/lib/catalog/labels";
import { enumValue, numericSpan, productName } from "@/lib/catalog/specs";
import type { Product } from "@/lib/catalog/types";
import { ProductTile } from "./product-tile";

export interface ProductCardProps {
  product: Product;
  /** 同类之最标签，放在图片左上角。 */
  badge?: string | undefined;
  /** 图片右上角的操作，例如加入对比。 */
  action?: ReactNode;
  /** 首屏卡片优先加载图片。 */
  priority?: boolean;
}

/**
 * 产品卡片，照 Airbnb 房源卡片的版式：
 * 方图 + 左上角标签 + 右上角操作；标题行右侧是磨盘尺寸（相当于评分）；
 * 两行灰字写品牌、类型和磨盘；最后一行加粗写重量（相当于价格）。
 */
export function ProductCard({ product, badge, action, priority = false }: ProductCardProps) {
  const name = productName(product);
  const burr = numericSpan(product, "burr_diameter");
  const weight = numericSpan(product, "weight");
  const joinParts = (...parts: (string | undefined)[]) => parts.filter((part) => part !== undefined).join(" · ");
  const makerLine = joinParts(product.brand, labelOf(GRINDER_TYPE_LABELS, enumValue(product, "grinder_type")));
  const burrLine = joinParts(
    labelOf(BURR_SHAPE_LABELS, enumValue(product, "burr_shape")),
    labelOf(ADJUSTMENT_LABELS, enumValue(product, "adjustment")),
  );
  const weightText = weight ? formatWeight(weight) : undefined;

  return (
    <article className="group relative">
      <div className="relative">
        <ProductTile
          image={product.image}
          sizes="(min-width: 1280px) 208px, (min-width: 1024px) 23vw, (min-width: 640px) 31vw, 46vw"
          priority={priority}
          className="aspect-square rounded-xl"
          imageClassName="transition-transform duration-300 ease-out motion-safe:group-hover:scale-[1.04]"
        />
        {badge ? (
          <span className="absolute top-3 left-3 rounded-full bg-card px-2.5 py-1 text-xs font-semibold text-card-foreground shadow-[0_1px_4px_rgb(0_0_0/0.18)]">
            {badge}
          </span>
        ) : null}
        {action ? <div className="absolute top-3 right-3 z-10">{action}</div> : null}
      </div>
      <div className="mt-3 text-[15px] leading-5">
        <div className="flex items-baseline justify-between gap-3">
          <h3 className="min-w-0 truncate font-medium">
            {/* 整张卡片可点，链接用伪元素铺满卡片。 */}
            <a
              href={`/grinders/${product.slug}/`}
              aria-label={name}
              className="after:absolute after:inset-0 after:rounded-xl"
            >
              {product.model}
            </a>
          </h3>
          {burr ? (
            <span className="flex shrink-0 items-center gap-1 tabular-nums">
              <BurrDot className="size-3" />
              {formatBurr(burr)}
            </span>
          ) : null}
        </div>
        <p className="truncate text-muted-foreground">{makerLine}</p>
        {burrLine !== "" ? <p className="truncate text-muted-foreground">{burrLine}</p> : null}
        {weightText ? (
          <p className="mt-1.5 truncate tabular-nums">
            <span className="font-semibold">{weightText.us}</span>{" "}
            <span className="text-muted-foreground">({weightText.metric})</span>
          </p>
        ) : null}
      </div>
    </article>
  );
}
