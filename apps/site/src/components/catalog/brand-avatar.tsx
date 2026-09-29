import { brandInitials } from "@/lib/catalog/brands";
import { cn } from "@/lib/utils";

/** 品牌圆标：黑底白字的首字母，照 Airbnb 房东头像的位置和大小。 */
export function BrandAvatar({ name, className }: { name: string; className?: string }) {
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
