import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ArrowUpRight } from "lucide-react";
import { BrandAvatar } from "@/components/catalog/brand-avatar";
import { BrandLogo } from "@/components/catalog/brand-logo";
import { CountryName } from "@/components/catalog/country-name";
import { JsonLd } from "@/components/site/json-ld";
import { CatalogHome } from "@/features/catalog/catalog-home";
import { brandHref } from "@/lib/catalog/brands";
import { countryInSentence } from "@/lib/catalog/countries";
import { loadBrands, loadCountryPageCodes, loadProducts } from "@/lib/catalog/data";

export const dynamicParams = false;

export function generateStaticParams() {
  return loadBrands().map((brand) => ({ slug: brand.slug }));
}

function findBrand(slug: string) {
  return loadBrands().find((brand) => brand.slug === slug);
}

export async function generateMetadata({ params }: PageProps<"/brands/[slug]">): Promise<Metadata> {
  const brand = findBrand((await params).slug);
  if (brand === undefined) return {};
  const count = brand.products.length;
  const origin = brand.country === null ? "" : ` from ${countryInSentence(brand.country)}`;
  return {
    title: `${brand.name} grinders`,
    description: `Specs for ${String(count)} ${brand.name} coffee ${count === 1 ? "grinder" : "grinders"}${origin}, with links to official sources.`,
    alternates: { canonical: brandHref(brand.name) },
  };
}

/**
 * 品牌页（页面清单 7，功能 11.2）：品牌标志、名字、所在国家和官网，加上和首页同一套筛选、排序和结果区，
 * 品牌已预先选好。款数只在下面的结果标题里出现一次，免得页头和列表各说一个数。
 */
export default async function BrandPage({ params }: PageProps<"/brands/[slug]">) {
  const products = loadProducts();
  const brand = findBrand((await params).slug) ?? notFound();
  const countryPages = loadCountryPageCodes();
  return (
    <>
      <JsonLd
        data={{
          "@graph": [
            {
              "@type": "Brand",
              name: brand.name,
              url: brand.site,
              ...(brand.logo ? { logo: brand.logo.src } : {}),
            },
            {
              "@type": "BreadcrumbList",
              itemListElement: [
                { "@type": "ListItem", position: 1, name: "Brands", item: "/brands/" },
                { "@type": "ListItem", position: 2, name: brand.name },
              ],
            },
          ],
        }}
      />
      <div className="mx-auto max-w-[1168px] px-5 pt-6 md:px-6">
        <nav aria-label="Breadcrumb" className="text-sm text-muted-foreground">
          <ol className="flex flex-wrap items-center gap-1.5">
            <li>
              <Link href="/brands/" className="hover:text-foreground hover:underline">
                Brands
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
            <BrandLogo logo={brand.logo} name={brand.name} />
          ) : (
            <BrandAvatar name={brand.name} icon={brand.icon} className="size-14 text-lg" />
          )}
          <div className="min-w-0">
            <h1 className="text-[26px] leading-tight font-semibold tracking-[-0.01em]">{brand.name}</h1>
            <p className="text-muted-foreground">
              {brand.country !== null ? (
                <>
                  <CountryName code={brand.country} linked={countryPages.has(brand.country)} /> ·{" "}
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
