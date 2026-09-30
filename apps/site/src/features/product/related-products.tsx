"use client";

import { CompareWithLink } from "@/components/catalog/card-actions";
import { ComparisonCard } from "@/components/catalog/comparison-card";
import { ProductCard } from "@/components/catalog/product-card";
import { ProductCarousel } from "@/components/catalog/product-carousel";
import { compareHref } from "@/lib/catalog/similar";
import type { Product } from "@/lib/catalog/types";
import { useI18n } from "@/lib/i18n/provider";

/** 参数相近的型号（功能 10.3）：卡片右上角直接打开「这款 vs 那款」的对比。 */
export function SimilarProducts({
  product,
  name,
  similar,
  badges,
}: {
  product: Product;
  name: string;
  similar: readonly Product[];
  /** 产品标识 → 是哪项参数的同类之最。 */
  badges: Readonly<Record<string, string>>;
}) {
  const i18n = useI18n();
  if (similar.length === 0) return null;
  return (
    <ProductCarousel
      title={i18n.t("product.similar")}
      items={similar}
      getKey={(item) => item.slug}
      renderItem={(item) => (
        <ProductCard
          product={item}
          badge={badges[item.slug]}
          action={
            <CompareWithLink
              href={compareHref(i18n, [product, item])}
              label={i18n.t("product.compareWith", { name })}
            />
          }
        />
      )}
    />
  );
}

/** 这款的热门对比组合，最多 3 组（功能 2.8、8.9）。 */
export function PopularComparisons({ pairs }: { pairs: readonly (readonly [Product, Product])[] }) {
  const i18n = useI18n();
  if (pairs.length === 0) return null;
  return (
    <section aria-labelledby="popular-comparisons" className="mx-auto max-w-[1168px] px-5 pt-10 md:px-6">
      <h2 id="popular-comparisons" className="mb-4 text-xl font-semibold tracking-[-0.01em] md:text-[22px]">
        {i18n.t("product.popularComparisons")}
      </h2>
      <div className="grid gap-x-5 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
        {pairs.map((pair) => (
          <ComparisonCard key={`${pair[0].slug}-${pair[1].slug}`} pair={pair} />
        ))}
      </div>
    </section>
  );
}
