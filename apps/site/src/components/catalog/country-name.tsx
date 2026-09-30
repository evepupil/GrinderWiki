import Link from "next/link";
import { countryHref, countryName } from "@/lib/catalog/countries";
import type { I18n } from "@/lib/i18n/translator";
import { cn } from "@/lib/utils";

/** 国家名；这个国家有国家页时链过去。 */
export function CountryName({
  i18n,
  code,
  linked,
  className,
}: {
  i18n: I18n;
  code: string;
  linked: boolean;
  className?: string;
}) {
  const name = countryName(i18n, code);
  if (!linked) return <span className={className}>{name}</span>;
  return (
    <Link
      href={countryHref(i18n, code)}
      className={cn("underline underline-offset-2 hover:text-foreground", className)}
    >
      {name}
    </Link>
  );
}
