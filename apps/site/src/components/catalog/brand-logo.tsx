import Image from "next/image";
import type { BrandMark } from "@/lib/catalog/types";
import type { I18n } from "@/lib/i18n/translator";
import { cn } from "@/lib/utils";

/**
 * 品牌横版标志：放在圆角底块里，和产品图一个做法。深色标志用浅底，
 * 白色标志用深底，明暗主题下都看得清。白底标志深色主题下正片叠底，和产品图一样融进底块。
 */
export function BrandLogo({
  i18n,
  logo,
  name,
  className,
}: {
  i18n: I18n;
  logo: BrandMark;
  name: string;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex h-16 max-w-60 shrink-0 items-center rounded-xl px-4 ring-1 ring-border",
        logo.tone === "light" ? "bg-tile-inverse" : "bg-tile",
        className,
      )}
    >
      <Image
        src={logo.src}
        alt={i18n.t("brands.logoAlt", { brand: name })}
        width={logo.width}
        height={logo.height}
        className={cn("max-h-9 w-auto max-w-full object-contain", logo.tone === "dark" && "dark:mix-blend-multiply")}
      />
    </span>
  );
}
