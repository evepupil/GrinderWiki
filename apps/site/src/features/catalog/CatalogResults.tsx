import { useId } from 'react';
import type {
  CatalogPage,
  CategoryDefinition,
  ParameterDefinition,
  PublicProduct,
  SearchSuggestion,
} from '@wiki-forge/catalog';
import { ParameterHelp } from '../../components/catalog/ParameterHelp';
import { FactValue } from '../../components/catalog/FactValue';
import { ParameterMiniScale } from '../../components/catalog/ParameterMiniScale';
import { ProductImage } from '../../components/catalog/ProductImage';
import { Button } from '../../components/ui/Button';
import type { CatalogView } from './use-catalog-state';
import { sourceNumberForFact } from './source-number';
import { capitalizeNoun, productNouns } from './product-nouns';

interface CatalogResultsProps {
  readonly products: readonly PublicProduct[];
  readonly suggestions?: CatalogPage['suggestions'];
  readonly category: CategoryDefinition;
  readonly columns: readonly string[];
  readonly comparedSlugs: readonly string[];
  readonly busy: boolean;
  readonly hasError: boolean;
  readonly view: CatalogView;
  readonly onComparedChange: (product: PublicProduct, checked: boolean) => void;
  readonly onClearFilters: () => void;
}

function listDefinitions(
  category: CatalogResultsProps['category'],
  columns: readonly string[],
): ParameterDefinition[] {
  return columns
    .map((key) => category.parameters.find((parameter) => parameter.key === key))
    .filter((parameter): parameter is ParameterDefinition => parameter !== undefined);
}

function productHref(product: PublicProduct): string {
  return `/products/${encodeURIComponent(product.slug)}/`;
}

function CompareControl({
  product,
  selectedSlugs,
  onChange,
}: {
  readonly product: PublicProduct;
  readonly selectedSlugs: readonly string[];
  readonly onChange: (product: PublicProduct, checked: boolean) => void;
}) {
  const checked = selectedSlugs.includes(product.slug);
  return (
    <label className="catalog-compare-control">
      <input
        aria-label={`Compare ${product.model}`}
        checked={checked}
        disabled={!checked && selectedSlugs.length >= 4}
        onChange={(event) => {
          onChange(product, event.currentTarget.checked);
        }}
        type="checkbox"
      />
      <span className="visually-hidden">Compare {product.model}</span>
    </label>
  );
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
    <div className="catalog-fact-with-scale">
      <FactValue
        fact={fact}
        definition={definition}
        {...(sourceNumber === undefined ? {} : { sourceNumber })}
      />
      <ParameterMiniScale
        definition={definition}
        position={product.enrichment?.positions[definition.key]}
      />
    </div>
  );
}

function ProductTable({
  products,
  definitions,
  productName,
  comparedSlugs,
  onComparedChange,
}: {
  readonly products: readonly PublicProduct[];
  readonly definitions: readonly ParameterDefinition[];
  readonly productName: string;
  readonly comparedSlugs: readonly string[];
  readonly onComparedChange: CatalogResultsProps['onComparedChange'];
}) {
  return (
    <div
      aria-label="Product results table"
      className="catalog-results__scroll"
      role="region"
      tabIndex={0}
    >
      <table className="catalog-results__table">
        <caption className="visually-hidden">{capitalizeNoun(productName)} specifications</caption>
        <thead>
          <tr>
            <th scope="col">{capitalizeNoun(productName)}</th>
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
                <div className="catalog-results__product-cell">
                  <CompareControl
                    onChange={onComparedChange}
                    product={product}
                    selectedSlugs={comparedSlugs}
                  />
                  <ProductHeading product={product} />
                </div>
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
  comparedSlugs,
  onComparedChange,
}: {
  readonly products: readonly PublicProduct[];
  readonly definitions: readonly ParameterDefinition[];
  readonly comparedSlugs: readonly string[];
  readonly onComparedChange: CatalogResultsProps['onComparedChange'];
}) {
  return (
    <div className="catalog-results__cards">
      {products.map((product) => (
        <article
          className="catalog-product-card"
          data-product-slug={product.slug}
          key={product.slug}
        >
          <div className="catalog-product-card__heading">
            <ProductHeading heading product={product} />
            <CompareControl
              onChange={onComparedChange}
              product={product}
              selectedSlugs={comparedSlugs}
            />
          </div>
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
  suggestions,
  category,
  columns,
  comparedSlugs,
  busy,
  hasError,
  view,
  onComparedChange,
  onClearFilters,
}: CatalogResultsProps) {
  const titleId = useId();
  const definitions = listDefinitions(category, columns);
  const nouns = productNouns(category);

  return (
    <section aria-busy={busy} aria-labelledby={titleId} className="catalog-results" data-results>
      <h2 className="visually-hidden" id={titleId} tabIndex={-1}>
        {capitalizeNoun(nouns.plural)} results
      </h2>
      {products.length > 0 ? (
        view === 'table' ? (
          <ProductTable
            comparedSlugs={comparedSlugs}
            definitions={definitions}
            onComparedChange={onComparedChange}
            productName={nouns.singular}
            products={products}
          />
        ) : (
          <ProductCards
            comparedSlugs={comparedSlugs}
            definitions={definitions}
            onComparedChange={onComparedChange}
            products={products}
          />
        )
      ) : busy ? (
        <p className="catalog-results__loading" role="status">
          Loading results
        </p>
      ) : !hasError ? (
        <div className="catalog-results__empty">
          <p>No {nouns.plural} match these filters.</p>
          <Button onClick={onClearFilters} variant="secondary">
            Remove filters
          </Button>
          {suggestions && suggestions.length > 0 && (
            <ul
              className="catalog-results__suggestions"
              aria-label={`Similar ${nouns.plural} names`}
            >
              {suggestions.slice(0, 5).map((suggestion: SearchSuggestion) => (
                <li key={suggestion.slug}>
                  <a href={`/products/${encodeURIComponent(suggestion.slug)}/`}>
                    {suggestion.brand} {suggestion.model}
                  </a>
                  {suggestion.match === 'near' && <span>Similar name</span>}
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </section>
  );
}
