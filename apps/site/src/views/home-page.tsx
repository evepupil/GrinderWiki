import type { Metadata } from "next";
import { JsonLd } from "@/components/site/json-ld";
import { CatalogHome } from "@/features/catalog/catalog-home";
import { countryShelves } from "@/lib/catalog/countries";
import { loadBrands, loadListingProducts } from "@/lib/catalog/data";
import { websiteGraph } from "@/lib/publish/structured-data";
import { getI18n } from "@/lib/site/load";
import { pageMetadata } from "./page-metadata";

export function homeMetadata(locale?: string): Metadata {
  const i18n = getI18n(locale);
  return pageMetadata(i18n, { description: i18n.t("meta.home.description"), path: "/" });
}

/** 首页（产品列表页，功能 16.1）；结构化数据写整个网站和站点主体（功能 12.5）。 */
export function HomePage({ locale }: { locale?: string }) {
  const i18n = getI18n(locale);
  return (
    <>
      <JsonLd data={{ "@graph": websiteGraph(i18n) }} />
      <CatalogHome products={loadListingProducts()} countries={countryShelves(i18n, loadBrands())} />
    </>
  );
}
