import Link from "next/link";
import type { I18n } from "@/lib/i18n/translator";
import { cn } from "@/lib/utils";
import { InlineSvg } from "./inline-svg";

/** 站标加小写连写的站名，用站点主色；站标图形来自站点包的 brand/mark.svg。 */
export function Logo({ i18n, className }: { i18n: I18n; className?: string }) {
  const wordmark = i18n.site.config.name.toLowerCase().replace(/\s+/g, "");
  return (
    <Link
      href={i18n.path("/")}
      aria-label={i18n.t("nav.home")}
      className={cn("items-center gap-1.5 text-brand", className)}
    >
      <InlineSvg markup={i18n.site.spec.icons.mark} className="size-8" />
      <span className="text-[22px] font-bold tracking-[-0.03em]">{wordmark}</span>
    </Link>
  );
}
