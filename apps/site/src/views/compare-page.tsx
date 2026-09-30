import type { Metadata } from "next";
import { CompareView } from "@/features/compare/compare-view";
import { loadProducts } from "@/lib/catalog/data";
import { getI18n } from "@/lib/site/load";
import { pageMetadata } from "./page-metadata";

export function compareMetadata(locale?: string): Metadata {
  const i18n = getI18n(locale);
  return pageMetadata(i18n, {
    title: i18n.t("meta.compare.title"),
    description: i18n.t("meta.compare.description"),
    path: "/compare/",
  });
}

export function ComparePage() {
  return <CompareView products={loadProducts()} />;
}
