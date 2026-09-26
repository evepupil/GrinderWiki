import { comparisonToSearch } from '@wiki-forge/catalog';
import type { CategoryDefinition, ParameterDefinition, PublicProduct } from '@wiki-forge/catalog';
import { FactValue } from '../../components/catalog/FactValue';
import { ProductImage } from '../../components/catalog/ProductImage';
import { sourceNumberForFact } from '../catalog/source-number';

interface ProductRelatedProps {
  readonly category: CategoryDefinition;
  readonly product: PublicProduct;
  readonly relatedProducts: readonly PublicProduct[];
}

function orderedDefinitions(category: CategoryDefinition): readonly ParameterDefinition[] {
  const keys = [...category.listFields, ...category.parameters.map((item) => item.key)];
  const seen = new Set<string>();
  return keys.flatMap((key) => {
    if (seen.has(key)) return [];
    seen.add(key);
    const definition = category.parameters.find((item) => item.key === key);
    return definition === undefined ? [] : [definition];
  });
}

function commonDefinitions(
  current: PublicProduct,
  candidate: PublicProduct,
  category: CategoryDefinition,
): readonly ParameterDefinition[] {
  return orderedDefinitions(category)
    .filter((definition) => {
      const currentFact = current.facts[definition.key];
      const candidateFact = candidate.facts[definition.key];
      return (
        currentFact !== undefined &&
        currentFact.sources.length > 0 &&
        candidateFact !== undefined &&
        candidateFact.sources.length > 0
      );
    })
    .slice(0, 3);
}

export function ProductRelated({ category, product, relatedProducts }: ProductRelatedProps) {
  const cards = relatedProducts
    .filter((candidate) => candidate.slug !== product.slug && candidate.images.length > 0)
    .map((candidate) => ({
      candidate,
      definitions: commonDefinitions(product, candidate, category),
    }))
    .filter(({ definitions }) => definitions.length > 0)
    .slice(0, 3);

  if (cards.length === 0) return null;

  return (
    <section
      aria-labelledby="product-related-title"
      className="product-content-section product-related"
      data-related-products
    >
      <h2 id="product-related-title">Similar specifications</h2>
      <ul className="product-related__list">
        {cards.map(({ candidate, definitions }) => (
          <li className="product-related__item" key={candidate.slug}>
            <a
              aria-label={`View ${candidate.brand} ${candidate.model}`}
              className="product-related__image"
              href={`/products/${encodeURIComponent(candidate.slug)}/`}
            >
              <ProductImage image={candidate.images[0]} size="thumbnail" />
            </a>
            <p className="product-related__brand">{candidate.brand}</p>
            <h3>
              <a href={`/products/${encodeURIComponent(candidate.slug)}/`}>{candidate.model}</a>
            </h3>
            <dl className="product-related__facts">
              {definitions.map((definition) => {
                const fact = candidate.facts[definition.key];
                if (fact === undefined) return null;
                const sourceNumber = sourceNumberForFact(candidate, fact);
                return (
                  <div key={definition.key}>
                    <dt>{definition.label}</dt>
                    <dd>
                      <FactValue
                        definition={definition}
                        fact={fact}
                        {...(sourceNumber === undefined ? {} : { sourceNumber })}
                      />
                    </dd>
                  </div>
                );
              })}
            </dl>
            <a
              className="product-related__compare"
              href={`/compare/?${comparisonToSearch([product.slug, candidate.slug])}`}
            >
              Compare
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
