import type { Metadata } from "next";
import { CatalogHome } from "@/features/catalog/catalog-home";
import { countryShelves } from "@/lib/catalog/countries";
import { loadBrands, loadProducts } from "@/lib/catalog/data";
import { getI18n } from "@/lib/site/load";
import { pageMetadata } from "./page-metadata";

export function homeMetadata(locale?: string): Metadata {
  const i18n = getI18n(locale);
  return pageMetadata(i18n, { description: i18n.t("meta.home.description"), path: "/" });
}

/** 首页（产品列表页，功能 16.1）。 */
export function HomePage({ locale }: { locale?: string }) {
  const i18n = getI18n(locale);
  return <CatalogHome products={loadProducts()} countries={countryShelves(i18n, loadBrands())} />;
}
