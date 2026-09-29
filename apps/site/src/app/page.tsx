import { CatalogHome } from "@/features/catalog/catalog-home";
import { countryShelves } from "@/lib/catalog/countries";
import { loadBrands, loadProducts } from "@/lib/catalog/data";

export default function HomePage() {
  return <CatalogHome products={loadProducts()} countries={countryShelves(loadBrands())} />;
}
