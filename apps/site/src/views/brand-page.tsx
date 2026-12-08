import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ArrowUpRight } from "lucide-react";
import { BrandAvatar } from "@/components/catalog/brand-avatar";
import { BrandLogo } from "@/components/catalog/brand-logo";
import { CountryName } from "@/components/catalog/country-name";
import { JsonLd } from "@/components/site/json-ld";
import { CatalogHome } from "@/features/catalog/catalog-home";
import { countryInSentence } from "@/lib/catalog/countries";
import { loadBrands, loadCountryPageCodes, loadListingProducts } from "@/lib/catalog/data";
import { shareImagePath } from "@/lib/publish/share-images";
import { breadcrumbList, ldUrl } from "@/lib/publish/structured-data";
import { getI18n } from "@/lib/site/load";
import { pageMetadata } from "./page-metadata";
import { slugParams } from "./static-params";

export function brandParams() {
  return slugParams(loadBrands().map((brand) => brand.slug));
}

function findBrand(slug: string) {
  return loadBrands().find((brand) => brand.slug === slug);
}

export function brandMetadata(locale: string | undefined, slug: string): Metadata {
  const i18n = getI18n(locale);
  const brand = findBrand(slug);
  if (brand === undefined) return {};
  return pageMetadata(i18n, {
    title: i18n.t("meta.brand.title", { brand: brand.name }),
    description: i18n.t("meta.brand.description", {
      brand: brand.name,
      count: brand.products.length,
      hasCountry: brand.country === null ? "no" : "yes",
      country: brand.country === null ? "" : countryInSentence(i18n, brand.country),
    }),
    path: `/brands/${brand.slug}/`,
    image: shareImagePath("brand", brand.slug),
    imageAlt: brand.name,
  });
}

/**
 * 品牌页（页面清单 7，功能 11.2）：品牌标志、名字、所在国家和官网，加上和首页同一套筛选、排序和结果区，
 * 品牌已预先选好。款数只在下面的结果标题里出现一次，免得页头和列表各说一个数。
 */
export function BrandPage({ locale, slug }: { locale?: string; slug: string }) {
  const i18n = getI18n(locale);
  const products = loadListingProducts();
  const brand = findBrand(slug) ?? notFound();
  const countryPages = loadCountryPageCodes();
  const brandsLabel = i18n.t("nav.brands");
  return (
    <>
      <JsonLd
        data={{
          "@graph": [
            {
              "@type": "Brand",
              name: brand.name,
              url: brand.site,
              ...(brand.logo ? { logo: ldUrl(i18n, brand.logo.src) } : {}),
            },
            breadcrumbList(i18n, [{ name: brandsLabel, path: i18n.path("/brands/") }, { name: brand.name }]),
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
              {brand.name}
            </li>
          </ol>
        </nav>
        <div className="mt-4 flex items-center gap-4">
          {brand.logo ? (
            <BrandLogo i18n={i18n} logo={brand.logo} name={brand.name} />
          ) : (
            <BrandAvatar name={brand.name} icon={brand.icon} className="size-14 text-lg" />
          )}
          <div className="min-w-0">
            <h1 className="text-[26px] leading-tight font-semibold tracking-[-0.01em]">{brand.name}</h1>
            <p className="text-muted-foreground">
              {brand.country !== null ? (
                <>
                  <CountryName i18n={i18n} code={brand.country} linked={countryPages.has(brand.country)} /> ·{" "}
                </>
              ) : null}
              <a
                href={brand.site}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-0.5 underline underline-offset-2"
              >
                {brand.host}
                <ArrowUpRight className="size-3.5" strokeWidth={2.25} aria-hidden="true" />
              </a>
            </p>
          </div>
        </div>
      </div>
      <CatalogHome products={products} onlyBrands={[brand.name]} />
    </>
  );
}
