import { compareHref } from "@/lib/catalog/similar";
import { hasLineage, type ProductLineage } from "@/lib/catalog/relations";
import { productHref, productName } from "@/lib/catalog/specs";
import type { Product } from "@/lib/catalog/types";
import type { I18n } from "@/lib/i18n/translator";

function GenerationRow({
  i18n,
  label,
  current,
  other,
  pair,
}: {
  i18n: I18n;
  label: string;
  current: Product;
  other: Product;
  /** 对比链接里的先后顺序，老一代放左边、新一代放右边更直观。 */
  pair: readonly [Product, Product];
}) {
  const otherName = productName(other);
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
      <div className="min-w-0">
        <p className="text-xs text-muted-foreground">{label}</p>
        <a
          href={productHref(i18n, other)}
          className="font-medium underline-offset-2 hover:underline"
          aria-label={otherName}
        >
          {otherName}
        </a>
      </div>
      <a
        href={compareHref(i18n, pair)}
        className="shrink-0 rounded-full border border-border px-3.5 py-1.5 text-sm font-medium transition-colors hover:border-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        aria-label={`${i18n.t("product.compare")}: ${productName(current)}, ${otherName}`}
      >
        {i18n.t("product.compare")}
      </a>
    </div>
  );
}

/** 产品页的换代链路和同系列成员：只展示已经收录进网站的产品链接。 */
export function ProductRelations({
  i18n,
  product,
  lineage,
}: {
  i18n: I18n;
  product: Product;
  lineage: ProductLineage;
}) {
  if (!hasLineage(lineage)) return null;
  const seriesHeading = lineage.seriesName
    ? `${i18n.t("product.sameSeries")} · ${lineage.seriesName}`
    : i18n.t("product.sameSeries");

  return (
    <div className="space-y-5">
      {lineage.previous ? (
        <GenerationRow
          i18n={i18n}
          label={i18n.t("product.previousGen")}
          current={product}
          other={lineage.previous}
          pair={[lineage.previous, product]}
        />
      ) : null}
      {lineage.next.map((item) => (
        <GenerationRow
          key={item.slug}
          i18n={i18n}
          label={i18n.t("product.nextGen")}
          current={product}
          other={item}
          pair={[product, item]}
        />
      ))}
      {lineage.seriesPeers.length > 0 ? (
        <div>
          <p className="mb-2.5 text-xs text-muted-foreground">{seriesHeading}</p>
          <ul className="flex flex-wrap gap-2">
            {lineage.seriesPeers.map((item) => (
              <li key={item.slug} className="max-w-full">
                <a
                  href={productHref(i18n, item)}
                  className="inline-block max-w-full truncate rounded-full border border-border px-3.5 py-1.5 text-sm transition-colors hover:border-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                >
                  {item.brand === product.brand ? item.model : productName(item)}
                </a>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
