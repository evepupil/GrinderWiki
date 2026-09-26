import { useId } from 'react';
import type { ParameterDefinition, PublicProduct } from '@wiki-forge/catalog';
import { ParameterHelp } from '../../components/catalog/ParameterHelp';
import { FactValue } from '../../components/catalog/FactValue';
import { ProductImage } from '../../components/catalog/ProductImage';
import { Button } from '../../components/ui/Button';
import type { CatalogView } from './use-catalog-state';
import { sourceNumberForFact } from './source-number';

interface CatalogResultsProps {
  readonly products: readonly PublicProduct[];
  readonly category: {
    readonly parameters: readonly ParameterDefinition[];
    readonly listFields: readonly string[];
  };
  readonly busy: boolean;
  readonly hasError: boolean;
  readonly view: CatalogView;
  readonly onClearFilters: () => void;
}

function listDefinitions(category: CatalogResultsProps['category']): ParameterDefinition[] {
  return category.listFields
    .map((key) => category.parameters.find((parameter) => parameter.key === key))
    .filter((parameter): parameter is ParameterDefinition => parameter !== undefined);
}

function productHref(product: PublicProduct): string {
  return `/products/${encodeURIComponent(product.slug)}/`;
}

function ProductHeading({
  product,
  heading = false,
}: {
  readonly product: PublicProduct;
  readonly heading?: boolean;
}) {
  const model = (
    <a className="catalog-product-heading__model" href={productHref(product)}>
      {product.model}
    </a>
  );
  return (
    <div className="catalog-product-heading">
      <ProductImage image={product.images[0]} size="thumbnail" />
      <div className="catalog-product-heading__copy">
        <p className="catalog-product-heading__brand">{product.brand}</p>
        {heading ? <h3 className="catalog-product-heading__title">{model}</h3> : model}
      </div>
    </div>
  );
}

function FactCell({
  product,
  definition,
}: {
  readonly product: PublicProduct;
  readonly definition: ParameterDefinition;
}) {
  const fact = product.facts[definition.key];
  const sourceNumber = sourceNumberForFact(product, fact);
  return (
    <FactValue
      fact={fact}
      definition={definition}
      {...(sourceNumber === undefined ? {} : { sourceNumber })}
    />
  );
}

function ProductTable({
  products,
  definitions,
}: {
  readonly products: readonly PublicProduct[];
  readonly definitions: readonly ParameterDefinition[];
}) {
  return (
    <div
      aria-label="Product results table"
      className="catalog-results__scroll"
      role="region"
      tabIndex={0}
    >
      <table className="catalog-results__table">
        <caption className="visually-hidden">Coffee grinder specifications</caption>
        <thead>
          <tr>
            <th scope="col">Product</th>
            {definitions.map((definition) => (
              <th key={definition.key} scope="col">
                <span className="catalog-results__parameter-heading">
                  <span>{definition.label}</span>
                  <ParameterHelp definition={definition} />
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {products.map((product) => (
            <tr data-product-slug={product.slug} key={product.slug}>
              <th scope="row">
                <ProductHeading product={product} />
              </th>
              {definitions.map((definition) => (
                <td key={definition.key}>
                  <FactCell definition={definition} product={product} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ProductCards({
  products,
  definitions,
}: {
  readonly products: readonly PublicProduct[];
  readonly definitions: readonly ParameterDefinition[];
}) {
  return (
    <div className="catalog-results__cards">
      {products.map((product) => (
        <article
          className="catalog-product-card"
          data-product-slug={product.slug}
          key={product.slug}
        >
          <ProductHeading heading product={product} />
          <dl className="catalog-product-card__facts">
            {definitions.map((definition) => (
              <div className="catalog-product-card__fact" key={definition.key}>
                <dt>{definition.label}</dt>
                <dd>
                  <FactCell definition={definition} product={product} />
                </dd>
              </div>
            ))}
          </dl>
        </article>
      ))}
    </div>
  );
}

export function CatalogResults({
  products,
  category,
  busy,
  hasError,
  view,
  onClearFilters,
}: CatalogResultsProps) {
  const titleId = useId();
  const definitions = listDefinitions(category);

  return (
    <section aria-busy={busy} aria-labelledby={titleId} className="catalog-results" data-results>
      <h2 className="visually-hidden" id={titleId} tabIndex={-1}>
        Product results
      </h2>
      {products.length > 0 ? (
        <>
          {view === 'table' && <ProductTable definitions={definitions} products={products} />}
          {view === 'cards' && <ProductCards definitions={definitions} products={products} />}
        </>
      ) : busy ? (
        <p className="catalog-results__loading" role="status">
          Loading results
        </p>
      ) : !hasError ? (
        <div className="catalog-results__empty">
          <p>No grinders match these filters.</p>
          <Button onClick={onClearFilters} variant="secondary">
            Clear filters
          </Button>
        </div>
      ) : null}
    </section>
  );
}
