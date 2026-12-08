import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BrandAvatar } from "@/components/catalog/brand-avatar";
import { JsonLd } from "@/components/site/json-ld";
import { CatalogHome } from "@/features/catalog/catalog-home";
import { brandHref } from "@/lib/catalog/brands";
import { countriesWithPages, countryInSentence } from "@/lib/catalog/countries";
import { loadBrands, loadListingProducts } from "@/lib/catalog/data";
import type { I18n } from "@/lib/i18n/translator";
import { breadcrumbList, itemList } from "@/lib/publish/structured-data";
import { getI18n } from "@/lib/site/load";
import { pageMetadata } from "./page-metadata";
import { slugParams } from "./static-params";

export function countryParams() {
  return slugParams(countriesWithPages(getI18n(), loadBrands()).map((country) => country.slug));
}

function findCountry(i18n: I18n, slug: string) {
  return countriesWithPages(i18n, loadBrands()).find((country) => country.slug === slug);
}

export function countryMetadata(locale: string | undefined, slug: string): Metadata {
  const i18n = getI18n(locale);
  const country = findCountry(i18n, slug);
  if (country === undefined) return {};
  const place = countryInSentence(i18n, country.code);
  return pageMetadata(i18n, {
    title: i18n.t("meta.country.title", { country: place }),
    description: i18n.t("meta.country.description", {
      count: country.products.length,
      country: place,
      brands: country.brands.map((brand) => brand.name).join(", "),
    }),
    path: `/countries/${country.slug}/`,
  });
}

/**
 * 国家页（2026-09-29 用户提出按国家分类）：这个国家的品牌一排，下面是这些品牌的产品，
 * 沿用首页的筛选、排序和表格。按品牌所在国家算，产地另在参数表里看。
 */
export function CountryPage({ locale, slug }: { locale?: string; slug: string }) {
  const i18n = getI18n(locale);
  const products = loadListingProducts();
  const country = findCountry(i18n, slug) ?? notFound();
  const brandsLabel = i18n.t("nav.brands");
  return (
    <>
      <JsonLd
        data={{
          "@graph": [
            breadcrumbList(i18n, [{ name: brandsLabel, path: i18n.path("/brands/") }, { name: country.name }]),
            itemList(
              i18n,
              country.name,
              country.brands.map((brand) => ({ name: brand.name, path: brandHref(i18n, brand.name) })),
            ),
          ],
        }}
      />
      <div className="mx-auto max-w-[1168px] px-5 pt-6 md:px-6">
        <nav aria-label={i18n.t("common.breadcrumb")} className="text-sm text-muted-foreground">
          <ol className="flex flex-wrap items-center gap-1.5">
            <li>
              <Link href={i18n.path("/brands/")} className="hover:text-foreground hover:underline">
                {brandsLabel}
              </Link>
            </li>
            <li aria-hidden="true">/</li>
            <li aria-current="page" className="text-foreground">
              {country.name}
            </li>
          </ol>
        </nav>
        <h1 className="mt-2 text-[26px] leading-tight font-semibold tracking-[-0.01em]">
          {i18n.t("country.heading", { country: countryInSentence(i18n, country.code) })}
        </h1>
        <ul className="mt-4 flex flex-wrap gap-2">
          {country.brands.map((brand) => (
            <li key={brand.slug}>
              <Link
                href={brandHref(i18n, brand.name)}
                className="flex h-11 items-center gap-2 rounded-full border border-input bg-card pr-4 pl-1.5 text-sm font-medium transition hover:border-foreground"
              >
                <BrandAvatar name={brand.name} icon={brand.icon} className="size-8 text-xs" />
                {brand.name}
              </Link>
            </li>
          ))}
        </ul>
      </div>
      <CatalogHome products={products} onlyBrands={country.brands.map((brand) => brand.name)} />
    </>
  );
}
