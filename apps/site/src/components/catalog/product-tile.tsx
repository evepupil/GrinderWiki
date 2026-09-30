import Image from "next/image";
import type { CSSProperties } from "react";
import type { Product } from "@/lib/catalog/types";
import { cn } from "@/lib/utils";

interface ProductTileProps {
  image: Product["image"];
  sizes: string;
  priority?: boolean;
  /** card：方形卡片，不透明的照片铺满；contain：宽幅大图和小缩略图，整张图居中完整显示。 */
  fit?: "card" | "contain";
  /** 覆盖图片自带的说明文字；装饰性缩略图传空字符串。 */
  alt?: string | undefined;
  className?: string;
  imageClassName?: string;
}

/**
 * 产品图底块。浅色下，不透明照片的底块用照片自己的底色，居中放图时看不出图片边框；
 * 深色下统一浅灰底，图片用正片叠底融进底块。
 */
export function ProductTile({
  image,
  sizes,
  priority = false,
  fit = "card",
  alt,
  className,
  imageClassName,
}: ProductTileProps) {
  const style = image?.background ? ({ "--tile-bg": image.background } as CSSProperties) : undefined;
  return (
    <div
      className={cn("relative overflow-hidden bg-[var(--tile-bg,var(--tile))] dark:bg-tile", className)}
      style={style}
    >
      {image ? (
        <Image
          src={image.src}
          alt={alt ?? image.alt}
          width={image.width}
          height={image.height}
          sizes={sizes}
          priority={priority}
          className={cn(
            "size-full dark:mix-blend-multiply",
            fit === "card" && image.opaque ? "object-cover" : "object-contain p-[8%]",
            imageClassName,
          )}
        />
      ) : null}
    </div>
  );
}
