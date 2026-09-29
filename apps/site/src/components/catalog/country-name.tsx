import Link from "next/link";
import { countryHref, countryName } from "@/lib/catalog/countries";
import { cn } from "@/lib/utils";

/** 国家名；这个国家有国家页时链过去。 */
export function CountryName({ code, linked, className }: { code: string; linked: boolean; className?: string }) {
  const name = countryName(code);
  if (!linked) return <span className={className}>{name}</span>;
  return (
    <Link href={countryHref(code)} className={cn("underline underline-offset-2 hover:text-foreground", className)}>
      {name}
    </Link>
  );
}
