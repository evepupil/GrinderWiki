import type { CategoryDefinition, PublicProduct } from '@wiki-forge/catalog';
import { ParameterScale } from '../../components/catalog/ParameterScale';
import { ProductQuestions } from './ProductQuestions';
import { ProductRelated } from './ProductRelated';
import { ProductRelations } from './ProductRelations';

interface ProductEnrichmentProps {
  readonly category: CategoryDefinition;
  readonly previousProduct: PublicProduct | undefined;
  readonly product: PublicProduct;
  readonly relatedProducts: readonly PublicProduct[];
  readonly relationSourceNumber: number | undefined;
  readonly sourceNumberByParameter: Readonly<Record<string, number>>;
  readonly variantProducts: readonly PublicProduct[];
}

export default function ProductEnrichment({
  category,
  previousProduct,
  product,
  relatedProducts,
  relationSourceNumber,
  sourceNumberByParameter,
  variantProducts,
}: ProductEnrichmentProps) {
  const enrichment = product.enrichment;
  const leaders = new Set(enrichment?.leaders ?? []);
  const scales = category.parameters.flatMap((definition) => {
    const position = enrichment?.positions[definition.key];
    if (
      position === undefined ||
      position.count < 3 ||
      !Number.isFinite(position.min) ||
      !Number.isFinite(position.max) ||
      position.max <= position.min
    ) {
      return [];
    }
    return [{ definition, position }];
  });

  return (
    <div className="product-enrichment">
      {scales.length > 0 && (
        <section
          aria-labelledby="product-scales-title"
          className="product-content-section product-parameter-scales"
        >
          <h2 id="product-scales-title">Parameter scales</h2>
          <div className="product-parameter-scales__list">
            {scales.map(({ definition, position }) => (
              <ParameterScale
                definition={definition}
                fact={product.facts[definition.key]}
                key={definition.key}
                leader={leaders.has(definition.key) && definition.preferredDirection !== undefined}
                position={position}
                {...(sourceNumberByParameter[definition.key] === undefined
                  ? {}
                  : { sourceNumber: sourceNumberByParameter[definition.key] })}
              />
            ))}
          </div>
        </section>
      )}
      <ProductQuestions
        category={category}
        product={product}
        sourceNumberByParameter={sourceNumberByParameter}
      />
      <ProductRelated category={category} product={product} relatedProducts={relatedProducts} />
      <ProductRelations
        previousProduct={previousProduct}
        product={product}
        relationSourceNumber={relationSourceNumber}
        variantProducts={variantProducts}
      />
    </div>
  );
}
