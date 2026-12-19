import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ProductView } from "@/features/product/product-view";
import { loadBrands, loadCountryPageCodes, loadProducts } from "@/lib/catalog/data";
import { productName } from "@/lib/catalog/specs";
import { productSubtitle, productVars, summaryLine } from "@/lib/catalog/summary";
import { productJsonPath, productMarkdownPath } from "@/lib/publish/product-files";
import { shareImagePath } from "@/lib/publish/share-images";
import { getI18n } from "@/lib/site/load";
import { pageMetadata } from "./page-metadata";
import { slugParams } from "./static-params";

// 每款产品一个静态页面（功能 12.1、12.2）；网址只认已生成的这些。

export function productParams() {
  return slugParams(loadProducts().map((product) => product.slug));
}

export function productMetadata(locale: string | undefined, slug: string): Metadata {
  const i18n = getI18n(locale);
  const product = loadProducts().find((p) => p.slug === slug);
  if (product === undefined) return {};
  // 搜索结果里的标题和一句摘要，都由参数生成（功能 12.6）。
  return pageMetadata(i18n, {
    title: i18n.t("meta.product.title", productVars(i18n, product)),
    description: i18n.t("meta.product.description", {
      subtitle: productSubtitle(i18n, product),
      summary: summaryLine(i18n, product),
    }),
    path: `/specs/${product.slug}/`,
    image: shareImagePath("product", product.slug),
    imageAlt: productName(product),
    // 默认语言才有这两份文件；网址只在定了正式域名、生成了文件时写。
    ...(i18n.isDefaultLocale && i18n.site.config.origin !== null
      ? { formats: { "application/json": productJsonPath(product), "text/markdown": productMarkdownPath(product) } }
      : {}),
  });
}

export function ProductPage({ locale, slug }: { locale?: string; slug: string }) {
  const i18n = getI18n(locale);
  const products = loadProducts();
  const product = products.find((p) => p.slug === slug) ?? notFound();
  const brand = loadBrands().find((b) => b.name === product.brand);
  const countryLinked = brand?.country != null && loadCountryPageCodes().has(brand.country);
  return <ProductView i18n={i18n} product={product} products={products} brand={brand} countryLinked={countryLinked} />;
}
