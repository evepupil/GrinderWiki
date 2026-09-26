import type { DerivedCatalog, ProductEnrichment } from '../content-types.js';
import type { CategoryDefinition, PublicProduct } from '../types.js';
import { deriveBrands } from './brands.js';
import { deriveRankings } from './rankings.js';
import { deriveSimilarProductSlugs } from './similarity.js';
import { deriveStatistics } from './statistics.js';

export { brandId } from './brands.js';
export { deriveSimilarProductSlugs } from './similarity.js';

export function deriveCatalogContent(
  products: readonly PublicProduct[],
  category: CategoryDefinition,
): DerivedCatalog {
  const statistics = deriveStatistics(products, category);
  const relatedSlugs = deriveSimilarProductSlugs(products, category);
  const enrichedProducts: Record<string, ProductEnrichment> = {};

  for (const product of products) {
    const stats = statistics.products.get(product.slug);
    enrichedProducts[product.slug] = {
      positions: stats?.positions ?? {},
      leaders: stats?.leaders ?? [],
      relatedSlugs: relatedSlugs[product.slug] ?? [],
    };
  }

  return {
    distributions: statistics.distributions,
    rankings: deriveRankings(products, category),
    brands: deriveBrands(products),
    products: enrichedProducts,
  };
}
