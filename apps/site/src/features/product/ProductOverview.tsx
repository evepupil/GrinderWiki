import type { CategoryDefinition, ParameterPosition, PublicProduct } from '@wiki-forge/catalog';

import { FactValue } from '../../components/catalog/FactValue';
import { ParameterHelp } from '../../components/catalog/ParameterHelp';
import {
  isUsableParameterPosition,
  ParameterMiniScale,
} from '../../components/catalog/ParameterMiniScale';
import { ProductGallery } from '../../components/catalog/ProductGallery';
import { SourcePopover } from '../../components/catalog/SourcePopover';
import { productNouns } from '../catalog/product-nouns';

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

function leaderLabel(
  definition: CategoryDefinition['parameters'][number],
  position: ParameterPosition,
): string {
  const joint = position.equalCount > 1;
  if (definition.key === 'weight' && definition.preferredDirection === 'lower') {
    return joint ? 'Joint lightest' : 'Lightest in group';
  }
  const direction = definition.preferredDirection === 'lower' ? 'lowest' : 'highest';
  const title = direction === 'lowest' ? 'Lowest' : 'Highest';
  const label = definition.label.toLocaleLowerCase('en-US');
  return joint ? `Joint ${direction} ${label}` : `${title} ${label} in group`;
}

export default function ProductOverview({
  product,
  category,
  sourceNumberByParameter,
  marketSourceNumber,
  availabilitySourceNumber,
}: ProductOverviewProps) {
  const nouns = productNouns(category);
  const marketEvidence = product.marketEvidence;
  const availabilitySource = product.availabilitySource;
  const leaderItems = category.parameters.flatMap((definition) => {
    const position = product.enrichment?.positions[definition.key];
    if (
      !product.enrichment?.leaders.includes(definition.key) ||
      definition.preferredDirection === undefined ||
      !isUsableParameterPosition(position)
    ) {
      return [];
    }
    return [{ definition, position }];
  });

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
          {leaderItems.length > 0 && (
            <div aria-label="Recorded leaders" className="product-overview__leaders">
              {leaderItems.map(({ definition, position }) => (
                <span data-product-leader={definition.key} key={definition.key}>
                  {leaderLabel(definition, position)}
                </span>
              ))}
            </div>
          )}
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
          <p>
            <a href={`/compare/?product=${encodeURIComponent(product.slug)}`}>
              Compare this {nouns.singular}
            </a>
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
              <div className="catalog-fact-with-scale">
                <FactValue
                  definition={definition}
                  fact={product.facts[key]}
                  {...(sourceNumber === undefined ? {} : { sourceNumber })}
                />
                <ParameterMiniScale
                  definition={definition}
                  position={product.enrichment?.positions[key]}
                  size="detail"
                />
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
