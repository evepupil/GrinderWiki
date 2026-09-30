import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ProductView } from "@/features/product/product-view";
import { loadBrands, loadCountryPageCodes, loadProducts } from "@/lib/catalog/data";
import { productName } from "@/lib/catalog/specs";
import { keyFactsLine, typePhrase } from "@/lib/catalog/summary";

// 每款产品一个静态页面（功能 12.1、12.2）；网址只认已生成的这些。
export const dynamicParams = false;

export function generateStaticParams() {
  return loadProducts().map((product) => ({ slug: product.slug }));
}

export async function generateMetadata({ params }: PageProps<"/grinders/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const product = loadProducts().find((p) => p.slug === slug);
  if (product === undefined) return {};
  const name = productName(product);
  // 搜索结果里的标题和一句摘要，都由参数生成（功能 12.6）。
  return {
    title: `${name} specs`,
    description: `${typePhrase(product)}: ${keyFactsLine(product)}. Full specifications with official sources.`,
    alternates: { canonical: `/grinders/${product.slug}/` },
  };
}

export default async function ProductPage({ params }: PageProps<"/grinders/[slug]">) {
  const { slug } = await params;
  const products = loadProducts();
  const product = products.find((p) => p.slug === slug) ?? notFound();
  const brand = loadBrands().find((b) => b.name === product.brand);
  const countryLinked = brand?.country != null && loadCountryPageCodes().has(brand.country);
  return <ProductView product={product} products={products} brand={brand} countryLinked={countryLinked} />;
}
