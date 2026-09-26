import type { PublicProduct } from '@wiki-forge/catalog';
import { SourcePopover } from '../../components/catalog/SourcePopover';

interface ProductRelationsProps {
  readonly product: PublicProduct;
  readonly previousProduct: PublicProduct | undefined;
  readonly relationSourceNumber: number | undefined;
  readonly variantProducts: readonly PublicProduct[];
}

function productName(product: PublicProduct): string {
  return `${product.brand} ${product.model}`;
}

export function ProductRelations({
  product,
  previousProduct,
  relationSourceNumber,
  variantProducts,
}: ProductRelationsProps) {
  const relations = product.relations;
  if (relations === undefined || relations === null) return null;

  const series = relations.series?.trim() ?? '';
  const family = relations.family?.trim() ?? '';
  if (previousProduct === undefined && variantProducts.length === 0 && !series && !family) {
    return null;
  }

  return (
    <section
      aria-labelledby="product-relations-title"
      className="product-content-section product-relations"
    >
      <h2 id="product-relations-title">
        Product relationships
        <SourcePopover
          label={`View relationship source for ${product.model}`}
          number={relationSourceNumber ?? 1}
          sources={[relations.source]}
        />
      </h2>
      <dl className="product-relations__list">
        {previousProduct !== undefined && (
          <div>
            <dt>Previous generation</dt>
            <dd>
              <a href={`/products/${encodeURIComponent(previousProduct.slug)}/`}>
                {productName(previousProduct)}
              </a>
            </dd>
          </div>
        )}
        {series.length > 0 && (
          <div>
            <dt>Series</dt>
            <dd>{series}</dd>
          </div>
        )}
        {family.length > 0 && (
          <div>
            <dt>Family</dt>
            <dd>{family}</dd>
          </div>
        )}
        {variantProducts.length > 0 && (
          <div>
            <dt>Variants</dt>
            <dd>
              <ul className="product-relations__variants">
                {variantProducts.map((variant) => (
                  <li key={variant.slug}>
                    <a href={`/products/${encodeURIComponent(variant.slug)}/`}>
                      {productName(variant)}
                    </a>
                  </li>
                ))}
              </ul>
            </dd>
          </div>
        )}
      </dl>
    </section>
  );
}
