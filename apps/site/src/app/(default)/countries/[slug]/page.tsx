import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { BrandAvatar } from "@/components/catalog/brand-avatar";
import { JsonLd } from "@/components/site/json-ld";
import { CatalogHome } from "@/features/catalog/catalog-home";
import { brandHref } from "@/lib/catalog/brands";
import { countriesWithPages, countryHref, countryInSentence } from "@/lib/catalog/countries";
import { loadBrands, loadProducts } from "@/lib/catalog/data";

export const dynamicParams = false;

export function generateStaticParams() {
  return countriesWithPages(loadBrands()).map((country) => ({ slug: country.slug }));
}

function findCountry(slug: string) {
  return countriesWithPages(loadBrands()).find((country) => country.slug === slug);
}

export async function generateMetadata({ params }: PageProps<"/countries/[slug]">): Promise<Metadata> {
  const country = findCountry((await params).slug);
  if (country === undefined) return {};
  const names = country.brands.map((brand) => brand.name).join(", ");
  const place = countryInSentence(country.code);
  return {
    title: `Coffee grinders from ${place}`,
    description: `Specs for ${String(country.products.length)} coffee grinders from brands based in ${place}: ${names}.`,
    alternates: { canonical: countryHref(country.code) },
  };
}

/**
 * 国家页（2026-09-29 用户提出按国家分类）：这个国家的品牌一排，下面是这些品牌的产品，
 * 沿用首页的筛选、排序和表格。按品牌所在国家算，产地另在参数表里看。
 */
export default async function CountryPage({ params }: PageProps<"/countries/[slug]">) {
  const products = loadProducts();
  const country = findCountry((await params).slug) ?? notFound();
  return (
    <>
      <JsonLd
        data={{
          "@type": "BreadcrumbList",
          itemListElement: [
            { "@type": "ListItem", position: 1, name: "Brands", item: "/brands/" },
            { "@type": "ListItem", position: 2, name: country.name },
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
              {country.name}
            </li>
          </ol>
        </nav>
        <h1 className="mt-2 text-[26px] leading-tight font-semibold tracking-[-0.01em]">
          Grinders from {countryInSentence(country.code)}
        </h1>
        <ul className="mt-4 flex flex-wrap gap-2">
          {country.brands.map((brand) => (
            <li key={brand.slug}>
              <Link
                href={brandHref(brand.name)}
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
