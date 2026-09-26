import { deriveCatalogContent } from '@wiki-forge/catalog';
import type { CategoryDefinition, DerivedCatalog, PublicProduct } from '@wiki-forge/catalog';
import { readPreparedContent, writeContentTables } from './database.js';

export { readPreparedContent, writeContentTables };

export function enrichProducts(
  products: readonly PublicProduct[],
  category: CategoryDefinition,
): { readonly products: PublicProduct[]; readonly content: DerivedCatalog } {
  const content = deriveCatalogContent(products, category);
  const publicSlugs = new Set(products.map(({ slug }) => slug));

  return {
    content,
    products: products.map((product) => {
      const enrichment = content.products[product.slug];
      const relations = product.relations;
      return {
        ...product,
        ...(enrichment === undefined ? {} : { enrichment }),
        ...(relations === undefined
          ? {}
          : {
              relations:
                relations === null
                  ? null
                  : {
                      ...relations,
                      previousSlug:
                        relations.previousSlug !== null &&
                        relations.previousSlug !== product.slug &&
                        publicSlugs.has(relations.previousSlug)
                          ? relations.previousSlug
                          : null,
                      variantSlugs: relations.variantSlugs.filter(
                        (slug) => slug !== product.slug && publicSlugs.has(slug),
                      ),
                    },
            }),
      };
    }),
  };
}
