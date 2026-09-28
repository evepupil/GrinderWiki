import Image from "next/image";
import { Check, Plus } from "lucide-react";
import { BurrDot } from "@/components/brand/burr-mark";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { formatBurr, formatWeight } from "@/lib/catalog/format";
import { ADJUSTMENT_LABELS, BURR_SHAPE_LABELS, GRINDER_TYPE_LABELS, labelOf } from "@/lib/catalog/labels";
import { enumValue, numericSpan, productName } from "@/lib/catalog/specs";
import type { Product } from "@/lib/catalog/types";
import { cn } from "@/lib/utils";

export interface ProductCardProps {
  product: Product;
  /** 同类之最标签，放在图片左上角。 */
  badge?: string | undefined;
  selected: boolean;
  /** 已选满 4 款时，没选中的卡片不能再加。 */
  compareFull: boolean;
  onToggleCompare: (slug: string) => void;
  /** 首屏卡片优先加载图片。 */
  priority?: boolean;
}

/**
 * 产品卡片，照 Airbnb 房源卡片的版式：
 * 方图 + 左上角标签 + 右上角加入对比；标题行右侧是磨盘尺寸（相当于评分）；
 * 两行灰字写类型和调节方式；最后一行加粗写重量（相当于价格）。
 */
export function ProductCard({
  product,
  badge,
  selected,
  compareFull,
  onToggleCompare,
  priority = false,
}: ProductCardProps) {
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
  const canToggle = selected || !compareFull;

  return (
    <article className="group relative">
      <div className="relative aspect-square overflow-hidden rounded-xl bg-tile">
        {product.image ? (
          <Image
            src={product.image.src}
            alt={product.image.alt}
            width={product.image.width}
            height={product.image.height}
            sizes="(min-width: 1280px) 208px, (min-width: 1024px) 23vw, (min-width: 640px) 31vw, 46vw"
            priority={priority}
            className={cn(
              "size-full mix-blend-multiply transition-transform duration-300 ease-out motion-safe:group-hover:scale-[1.04]",
              product.image.opaque ? "object-cover" : "object-contain p-[8%]",
            )}
          />
        ) : null}
        {badge ? (
          <span className="absolute top-3 left-3 rounded-full bg-card px-2.5 py-1 text-xs font-semibold text-card-foreground shadow-[0_1px_4px_rgb(0_0_0/0.18)]">
            {badge}
          </span>
        ) : null}
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              aria-pressed={selected}
              aria-label={selected ? `Remove ${name} from comparison` : `Add ${name} to comparison`}
              disabled={!canToggle}
              onClick={() => onToggleCompare(product.slug)}
              className="absolute top-3 right-3 z-10 grid size-8 place-items-center rounded-full bg-card text-foreground shadow-[0_1px_4px_rgb(0_0_0/0.18)] transition hover:scale-105 disabled:cursor-not-allowed disabled:opacity-50 aria-pressed:bg-foreground aria-pressed:text-background"
            >
              {selected ? (
                <Check className="size-4" strokeWidth={2.75} aria-hidden="true" />
              ) : (
                <Plus className="size-4" strokeWidth={2.75} aria-hidden="true" />
              )}
            </button>
          </TooltipTrigger>
          <TooltipContent sideOffset={6}>{selected ? "Remove from comparison" : "Add to comparison"}</TooltipContent>
        </Tooltip>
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
