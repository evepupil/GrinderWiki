import type { PublicProduct } from '@wiki-forge/catalog';

interface ComparisonTrayProps {
  readonly products: readonly PublicProduct[];
  readonly selectedSlugs: readonly string[];
  readonly productNamePlural?: string;
  readonly onRemove: (slug: string) => void;
}

export function ComparisonTray({
  products,
  selectedSlugs,
  productNamePlural = 'products',
  onRemove,
}: ComparisonTrayProps) {
  if (selectedSlugs.length === 0) return null;
  const bySlug = new Map(products.map((product) => [product.slug, product]));
  const compareUrl = new URLSearchParams();
  for (const slug of selectedSlugs) compareUrl.append('product', slug);

  return (
    <aside
      aria-label={`Selected ${productNamePlural} for comparison`}
      className="catalog-comparison-tray"
      data-comparison-tray
    >
      <div className="catalog-comparison-tray__inner">
        <ul className="catalog-comparison-tray__products">
          {selectedSlugs.map((slug) => {
            const product = bySlug.get(slug);
            return (
              <li className="catalog-comparison-tray__product" key={slug}>
                <span>{product?.model ?? slug}</span>
                <button
                  aria-label={`Remove ${product?.model ?? slug} from comparison`}
                  className="catalog-comparison-tray__remove"
                  onClick={() => {
                    onRemove(slug);
                  }}
                  type="button"
                >
                  <span aria-hidden="true">×</span>
                </button>
              </li>
            );
          })}
        </ul>
        {selectedSlugs.length >= 2 && (
          <a className="catalog-comparison-tray__link" href={`/compare/?${compareUrl.toString()}`}>
            Compare {selectedSlugs.length} {productNamePlural}
          </a>
        )}
      </div>
    </aside>
  );
}
