import type { Metadata } from "next";
import { CompareView } from "@/features/compare/compare-view";
import { loadProducts } from "@/lib/catalog/data";

export const metadata: Metadata = {
  title: "Compare grinders",
  description: "Compare coffee grinder specs side by side, with links to official sources.",
  alternates: { canonical: "/compare/" },
};

export default function ComparePage() {
  return <CompareView products={loadProducts()} />;
}
