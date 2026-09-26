import type { CategoryDefinition, PublicProduct } from '@wiki-forge/catalog';

import { FactValue } from '../../components/catalog/FactValue';
import { ParameterHelp } from '../../components/catalog/ParameterHelp';
import { ProductGallery } from '../../components/catalog/ProductGallery';
import { SourcePopover } from '../../components/catalog/SourcePopover';

interface ProductOverviewProps {
  product: PublicProduct;
  category: CategoryDefinition;
  sourceNumberByParameter: Readonly<Record<string, number>>;
  marketSourceNumber: number | undefined;
  availabilitySourceNumber: number | undefined;
}

const SUMMARY_FACT_KEYS = ['burr_diameter', 'weight', 'capacity'] as const;

function availabilityLabel(availability: PublicProduct['availability']): string {
  if (availability === 'available') return 'Available';
  if (availability === 'discontinued') return 'Discontinued';
  return 'Availability unknown';
}

export default function ProductOverview({
  product,
  category,
  sourceNumberByParameter,
  marketSourceNumber,
  availabilitySourceNumber,
}: ProductOverviewProps) {
  const marketEvidence = product.marketEvidence;
  const availabilitySource = product.availabilitySource;

  return (
    <section aria-labelledby="product-title" className="product-overview">
      <div className="product-overview__main">
        {product.images.length > 0 && (
          <div className="product-overview__image">
            <ProductGallery images={product.images} model={product.model} />
          </div>
        )}

        <div className="product-overview__identity">
          <p className="product-overview__brand">
            <span>{product.brand}</span>
            {marketSourceNumber !== undefined && (
              <SourcePopover
                label={`View source for ${product.brand} ${product.model}`}
                number={marketSourceNumber}
                sources={[marketEvidence]}
              />
            )}
          </p>
          <h1 id="product-title">{product.model}</h1>
          <p className="product-overview__availability" data-availability={product.availability}>
            <span>{availabilityLabel(product.availability)}</span>
            {availabilitySource !== null && availabilitySourceNumber !== undefined && (
              <SourcePopover
                label={`View availability source for ${product.model}`}
                number={availabilitySourceNumber}
                sources={[availabilitySource]}
              />
            )}
          </p>
        </div>
      </div>

      <div aria-label="Key specifications" className="product-overview__key-facts" role="group">
        {SUMMARY_FACT_KEYS.map((key) => {
          const definition = category.parameters.find((item) => item.key === key);
          if (definition === undefined) return null;
          const sourceNumber = sourceNumberByParameter[key];

          return (
            <div className="product-overview__key-fact" key={key}>
              <div className="product-overview__key-fact-label">
                <span>{definition.label}</span>
                <ParameterHelp definition={definition} />
              </div>
              <FactValue
                definition={definition}
                fact={product.facts[key]}
                {...(sourceNumber === undefined ? {} : { sourceNumber })}
              />
            </div>
          );
        })}
      </div>
    </section>
  );
}
