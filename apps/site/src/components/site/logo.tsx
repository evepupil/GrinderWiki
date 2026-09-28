import Link from "next/link";
import { BurrMark } from "@/components/brand/burr-mark";
import { siteConfig } from "@/lib/site-config";
import { cn } from "@/lib/utils";

/** 站标加小写连写的站名，用站点主色。 */
export function Logo({ className }: { className?: string }) {
  const wordmark = siteConfig.name.toLowerCase().replace(/\s+/g, "");
  return (
    <Link href="/" aria-label={`${siteConfig.name} home`} className={cn("items-center gap-1.5 text-brand", className)}>
      <BurrMark className="size-8" />
      <span className="text-[22px] font-bold tracking-[-0.03em]">{wordmark}</span>
    </Link>
  );
}
