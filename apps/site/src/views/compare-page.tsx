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
    // 对比的内容按网址在浏览器里出来，网页本身只是空的对比工具：不收录，链接照样跟。
    noindex: true,
  });
}

export function ComparePage() {
  return <CompareView products={loadProducts()} />;
}
