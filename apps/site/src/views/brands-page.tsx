import type { Metadata } from "next";
import { BrandCard } from "@/components/catalog/brand-card";
import { SectionHeading } from "@/components/catalog/section-heading";
import { JsonLd } from "@/components/site/json-ld";
import { brandHref, type BrandInfo } from "@/lib/catalog/brands";
import { countriesOf, countryHref } from "@/lib/catalog/countries";
import { loadBrands, loadCountryPageCodes } from "@/lib/catalog/data";
import type { I18n } from "@/lib/i18n/translator";
import { itemList } from "@/lib/publish/structured-data";
import { getI18n } from "@/lib/site/load";
import { cn } from "@/lib/utils";
import { pageMetadata } from "./page-metadata";

export function brandsMetadata(locale?: string): Metadata {
  const i18n = getI18n(locale);
  return pageMetadata(i18n, {
    title: i18n.t("meta.brands.title"),
    description: i18n.t("meta.brands.description"),
    path: "/brands/",
  });
}

/**
 * 一个国家占几列：有几个品牌占几列，最多一整行。块里的品牌卡片按同样的列宽排，和别的块上下对齐；
 * 只有一个品牌的国家各占一列并排，不会一国一行、右边大片空着。
 */
function spanOf(count: number): { block: string; grid: string } {
  if (count >= 4) {
    return { block: "sm:col-span-2 lg:col-span-3 xl:col-span-4", grid: "sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" };
  }
  if (count === 3) return { block: "sm:col-span-2 lg:col-span-3", grid: "sm:grid-cols-2 lg:grid-cols-3" };
  if (count === 2) return { block: "sm:col-span-2", grid: "sm:grid-cols-2" };
  return { block: "", grid: "" };
}

function CountryBlock({
  i18n,
  id,
  title,
  href,
  brands,
}: {
  i18n: I18n;
  id: string;
  title: string;
  href: string | null;
  brands: readonly BrandInfo[];
}) {
  const span = spanOf(brands.length);
  return (
    <section aria-labelledby={id} className={cn("min-w-0", span.block)}>
      <SectionHeading id={id} title={title} href={href} />
      <ul className={cn("mt-4 grid grid-cols-1 gap-x-5 gap-y-9", span.grid)}>
        {brands.map((brand) => (
          <li key={brand.slug}>
            <BrandCard i18n={i18n} brand={brand} headingLevel="h3" />
          </li>
        ))}
      </ul>
    </section>
  );
}

/**
 * 品牌列表页（页面清单 6，功能 11.1）：按品牌所在国家分块，在售款数多的国家在前；
 * 够数出国家页的国家，标题可点进国家页。还没收到国家的品牌放在最后一块。
 */
export function BrandsPage({ locale }: { locale?: string }) {
  const i18n = getI18n(locale);
  const brands = loadBrands();
  const countryPages = loadCountryPageCodes();
  const unplaced = brands.filter((brand) => brand.country === null);
  return (
    <div className="mx-auto max-w-[1168px] px-5 pt-6 pb-16 md:px-6">
      <JsonLd
        data={itemList(
          i18n,
          i18n.t("brands.heading"),
          brands.map((brand) => ({ name: brand.name, path: brandHref(i18n, brand.name) })),
        )}
      />
      <h1 className="text-[26px] leading-tight font-semibold tracking-[-0.01em]">{i18n.t("brands.heading")}</h1>
      <div className="mt-8 grid grid-flow-row-dense grid-cols-1 gap-x-5 gap-y-12 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {countriesOf(i18n, brands).map((country) => (
          <CountryBlock
            key={country.code}
            i18n={i18n}
            id={`country-${country.code}`}
            title={country.name}
            href={countryPages.has(country.code) ? countryHref(i18n, country.code) : null}
            brands={country.brands}
          />
        ))}
        {unplaced.length > 0 ? (
          <CountryBlock i18n={i18n} id="country-other" title={i18n.t("brands.other")} href={null} brands={unplaced} />
        ) : null}
      </div>
    </div>
  );
}
