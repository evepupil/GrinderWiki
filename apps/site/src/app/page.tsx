import { CatalogHome } from "@/features/catalog/catalog-home";
import { loadProducts } from "@/lib/catalog/data";

export default function HomePage() {
  return <CatalogHome products={loadProducts()} />;
}
