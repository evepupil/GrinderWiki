import Image from "next/image";
import { brandInitials } from "@/lib/catalog/brands";
import type { BrandMark } from "@/lib/catalog/types";
import { cn } from "@/lib/utils";

/**
 * 品牌圆标，照 Airbnb 房东头像的位置和大小。有官网的方形小图标就显示图标，
 * 没有就用黑底白字的首字母。白色图标（给深色页头用的）配深色底；
 * 其余图标深色主题下和产品图一样正片叠底，白底图标不会露出一块白。
 */
export function BrandAvatar({ name, icon, className }: { name: string; icon?: BrandMark | null; className?: string }) {
  if (icon) {
    return (
      <span
        aria-hidden="true"
        className={cn(
          "relative block size-10 shrink-0 overflow-hidden rounded-full ring-1 ring-border",
          icon.tone === "light" ? "bg-tile-inverse" : "bg-tile",
          className,
        )}
      >
        <Image
          src={icon.src}
          alt=""
          width={icon.width}
          height={icon.height}
          className={cn("size-full object-cover", icon.tone === "dark" && "dark:mix-blend-multiply")}
        />
      </span>
    );
  }
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid size-10 shrink-0 place-items-center rounded-full bg-foreground text-sm font-semibold text-background",
        className,
      )}
    >
      {brandInitials(name)}
    </span>
  );
}
