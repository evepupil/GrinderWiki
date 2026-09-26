import { compareProducts, formatFact } from '@wiki-forge/catalog';
import type {
  CategoryDefinition,
  ComparisonResult,
  ProductFact,
  PublicProduct,
} from '@wiki-forge/catalog';
import { FactValue } from '../../components/catalog/FactValue';
import { ParameterHelp } from '../../components/catalog/ParameterHelp';
import { ParameterMiniScale } from '../../components/catalog/ParameterMiniScale';
import { ProductImage } from '../../components/catalog/ProductImage';
import { Button } from '../../components/ui/Button';
import { sourceNumberForFact } from '../catalog/source-number';
import { ProductPicker } from '../search/ProductPicker';

interface CompareTableProps {
  slugs: readonly string[];
  productsBySlug: Readonly<Record<string, PublicProduct>>;
  loadedCurrentSelection: boolean;
  hasError: boolean;
  onlyDifferences: boolean;
  pickerTarget: number | null;
  databaseUrl: string;
  category: CategoryDefinition;
  brands: readonly string[];
  onRemove: (slug: string) => void;
  onReplace: (index: number) => void;
  onSelectProduct: (slug: string) => void;
  relatedProducts: readonly PublicProduct[];
  relatedError: boolean;
  relatedBusy: boolean;
  onAddRelatedProduct: (slug: string) => void;
  onRetryRelated: () => void;
}

function fullName(product: PublicProduct | undefined): string {
  return product ? `${product.brand} ${product.model}` : 'Unavailable product';
}

function summaryText(
  summary: ComparisonResult['summaries'][number],
  definition: ComparisonResult['rows'][number]['definition'],
  products: Readonly<Record<string, PublicProduct>>,
): string | null {
  const first = products[summary.firstSlug];
  const second = products[summary.secondSlug];
  if (!first || !second) return null;

  const difference: ProductFact = {
    value: Math.abs(summary.difference),
    unit: definition.unit,
    sources: [],
  };
  const amount = formatFact(difference, definition).primary;
  const direction = summary.difference > 0 ? 'more' : 'less';
  return `${first.brand} ${first.model} has ${amount} ${direction} ${definition.label.toLowerCase()} than ${second.brand} ${second.model}.`;
}

export function CompareTable({
  slugs,
  productsBySlug,
  loadedCurrentSelection,
  hasError,
  onlyDifferences,
  pickerTarget,
  databaseUrl,
  category,
  brands,
  onRemove,
  onReplace,
  onSelectProduct,
  relatedProducts,
  relatedError,
  relatedBusy,
  onAddRelatedProduct,
  onRetryRelated,
}: CompareTableProps) {
  const orderedProducts = slugs.flatMap((slug) => {
    const product = productsBySlug[slug];
    return product ? [product] : [];
  });
  const comparisonProducts = loadedCurrentSelection ? orderedProducts : [];
  const comparison = compareProducts(comparisonProducts, category);
  const productsAvailable =
    loadedCurrentSelection && slugs.length > 0 && orderedProducts.length === slugs.length;
  const comparisonByParameter = new Map(comparison.rows.map((row) => [row.definition.key, row]));
  const visibleGroups = category.groups.flatMap((group) => {
    const rows = comparison.rows.filter(
      (row) =>
        row.definition.group === group.key && !(onlyDifferences && productsAvailable && row.equal),
    );
    return rows.length === 0 ? [] : [{ group, rows }];
  });
  const visibleRowCount = visibleGroups.reduce((total, group) => total + group.rows.length, 0);
  const replacementExcludeSlugs =
    pickerTarget === null ? slugs : slugs.filter((_, index) => index !== pickerTarget);
  const compareStyle = {
    '--compare-count': String(Math.max(1, slugs.length)),
  } as React.CSSProperties;

  return (
    <>
      <div
        aria-label="Grinder specification comparison"
        className="compare-table-scroll"
        role="region"
        tabIndex={0}
      >
        <div className="compare-table" role="table" style={compareStyle}>
          <div className="compare-header-row" role="row">
            <div className="compare-header-label" role="columnheader">
              Specifications
            </div>
            {slugs.map((slug, index) => {
              const product = productsBySlug[slug];
              const isUnavailable = loadedCurrentSelection && product === undefined;
              const replaceIsOpen = pickerTarget === index;
              return (
                <div
                  className="compare-product-column"
                  data-compare-slug={slug}
                  key={slug}
                  role="columnheader"
                >
                  {product ? (
                    <>
                      <p className="compare-product-column__brand">{product.brand}</p>
                      <a
                        className="compare-product-column__model"
                        href={`/products/${encodeURIComponent(product.slug)}/`}
                      >
                        {product.model}
                      </a>
                      <a
                        aria-label={`View ${product.brand} ${product.model}`}
                        className="compare-product-column__image-link"
                        href={`/products/${encodeURIComponent(product.slug)}/`}
                      >
                        <ProductImage image={product.images[0]} size="thumbnail" />
                      </a>
                    </>
                  ) : (
                    <div className="compare-product-column__missing">
                      <strong>
                        {isUnavailable
                          ? 'Unavailable product'
                          : hasError
                            ? 'Could not load product'
                            : 'Loading product'}
                      </strong>
                      <code>{slug}</code>
                    </div>
                  )}
                  <div className="compare-product-column__actions">
                    <Button
                      className="compare-action"
                      onClick={() => {
                        onRemove(slug);
                      }}
                      size="compact"
                      variant="ghost"
                    >
                      Remove
                    </Button>
                    <Button
                      className="compare-action"
                      onClick={() => {
                        onReplace(index);
                      }}
                      size="compact"
                      variant="secondary"
                    >
                      Replace
                    </Button>
                  </div>
                  {replaceIsOpen && (
                    <div className="compare-product-column__picker">
                      <ProductPicker
                        brands={brands}
                        category={category}
                        databaseUrl={databaseUrl}
                        excludeSlugs={replacementExcludeSlugs}
                        label={`Replace ${fullName(product)}`}
                        onSelect={onSelectProduct}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {visibleGroups.map(({ group, rows }) => (
            <details className="compare-group" key={group.key} open>
              <summary className="compare-group__summary">{group.label}</summary>
              <div className="compare-group__rows" role="rowgroup">
                {rows.map((row) => {
                  const definition = row.definition;
                  return (
                    <div
                      className="compare-spec-row"
                      data-compare-parameter={definition.key}
                      key={definition.key}
                      role="row"
                    >
                      <div
                        className="compare-parameter-label"
                        id={`compare-label-${definition.key}`}
                        role="rowheader"
                      >
                        <span>{definition.label}</span>
                        <ParameterHelp definition={definition} />
                      </div>
                      {slugs.map((slug) => {
                        const product = productsBySlug[slug];
                        const fact = product?.facts[definition.key];
                        const sourceNumber = product
                          ? sourceNumberForFact(product, fact)
                          : undefined;
                        const isPreferred = row.preferredSlugs.includes(slug);
                        return (
                          <div
                            aria-labelledby={`compare-label-${definition.key}`}
                            className="compare-spec-cell"
                            key={slug}
                            role="cell"
                          >
                            <div className="catalog-fact-with-scale">
                              <FactValue
                                definition={definition}
                                fact={fact}
                                {...(sourceNumber === undefined ? {} : { sourceNumber })}
                              />
                              <ParameterMiniScale
                                definition={definition}
                                position={product?.enrichment?.positions[definition.key]}
                              />
                            </div>
                            {isPreferred && definition.preferredDirection && (
                              <span className="compare-preference">
                                {definition.preferredDirection === 'lower' ? 'Lower' : 'Higher'}{' '}
                                {definition.label.toLowerCase()}
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </details>
          ))}
        </div>
      </div>

      {onlyDifferences && productsAvailable && visibleRowCount === 0 && (
        <p className="compare-no-differences">No differences in the recorded specifications.</p>
      )}

      {loadedCurrentSelection && comparison.summaries.length > 0 && (
        <section aria-labelledby="compare-summary-title" className="compare-summary">
          <h2 id="compare-summary-title">Key differences</h2>
          <ul>
            {comparison.summaries.slice(0, 3).map((summary, index) => {
              const definition = comparisonByParameter.get(summary.parameterKey)?.definition;
              const text = definition ? summaryText(summary, definition, productsBySlug) : null;
              return text ? (
                <li key={`${summary.parameterKey}:${index.toString()}`}>{text}</li>
              ) : null;
            })}
          </ul>
        </section>
      )}

      {relatedProducts.length > 0 && (
        <section
          aria-labelledby="compare-related-title"
          className="compare-related"
          data-related-products
        >
          <h2 id="compare-related-title">Related {category.productNamePlural ?? 'products'}</h2>
          <ul>
            {relatedProducts.map((product) => {
              const name = fullName(product);
              const alreadySelected = slugs.includes(product.slug);
              return (
                <li className="compare-related-product" key={product.slug}>
                  <a
                    aria-label={`View ${name}`}
                    className="compare-related-product__link"
                    href={`/products/${encodeURIComponent(product.slug)}/`}
                  >
                    <ProductImage image={product.images[0]} size="thumbnail" />
                    <span className="compare-related-product__name">
                      <span className="compare-related-product__brand">{product.brand}</span>
                      <span className="compare-related-product__model">{product.model}</span>
                    </span>
                  </a>
                  <Button
                    aria-label={`Add ${name} to comparison`}
                    className="compare-related-product__add"
                    disabled={slugs.length >= 4 || alreadySelected}
                    onClick={() => {
                      onAddRelatedProduct(product.slug);
                    }}
                    size="compact"
                  >
                    Add to comparison
                  </Button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {relatedError && (
        <section
          aria-labelledby="compare-related-error-title"
          className="compare-related compare-related--error"
          data-related-products
        >
          <h2 id="compare-related-error-title">
            Related {category.productNamePlural ?? 'products'}
          </h2>
          <div role="alert">
            <p>Could not load related {category.productNamePlural ?? 'products'}.</p>
            <Button disabled={relatedBusy} onClick={onRetryRelated}>
              {relatedBusy ? 'Retrying' : 'Retry'}
            </Button>
          </div>
        </section>
      )}
    </>
  );
}
