import type { ReactNode } from "react";
import type { BrandInfo } from "@/lib/catalog/brands";
import { displayOrder } from "@/lib/catalog/parameters";
import { productQuestions } from "@/lib/catalog/questions";
import { hasLineage, lineageOf } from "@/lib/catalog/relations";
import { comparisonPartners, similarProducts } from "@/lib/catalog/similar";
import { numberSources } from "@/lib/catalog/sources";
import { productName } from "@/lib/catalog/specs";
import { highlightsOf, productSubtitle, summaryLine } from "@/lib/catalog/summary";
import { computeSuperlatives } from "@/lib/catalog/superlatives";
import type { Product } from "@/lib/catalog/types";
import type { I18n } from "@/lib/i18n/translator";
import { KeyFactsBar, KeyFactsCard } from "./key-facts";
import { ProductGallery } from "./product-gallery";
import { ProductHeader } from "./product-header";
import { ProductOverview } from "./product-overview";
import { ProductRelations } from "./product-relations";
import { BrandRow, ProductHighlights, SuperlativeBox } from "./product-highlights";
import { PopularComparisons, SimilarProducts } from "./related-products";
import { ProductAnswers, SourceList, SpecSections } from "./spec-sections";
import { ProductStructuredData } from "./structured-data";

/** 左栏的一节，节与节之间一条细线，照 Airbnb 房源页。 */
function Block({ children }: { children: ReactNode }) {
  return <section className="border-t border-border py-8">{children}</section>;
}

/**
 * 产品页（页面清单 2），照 Airbnb 房源页的结构：标题行、首图、左栏正文 + 右栏吸顶参数卡，
 * 底部是相近型号和热门对比。整页在构建时生成，正文直接在网页里（功能 12.2）。
 */
export function ProductView({
  i18n,
  product,
  products,
  brand,
  countryLinked,
}: {
  i18n: I18n;
  product: Product;
  products: readonly Product[];
  /** 这款的品牌资料（官网、国家、图标）；还没收到时为空。 */
  brand: BrandInfo | undefined;
  countryLinked: boolean;
}) {
  const site = i18n.site;
  const name = productName(product);
  const listed = products.filter((p) => p.availability === "available");
  const badges = computeSuperlatives(site, listed);
  const badge = badges.get(product.slug);
  const numbering = numberSources(product, displayOrder(site));
  const answers = productQuestions(i18n, product);
  const highlights = highlightsOf(i18n, product, listed);
  const lineage = lineageOf(product, products);
  const similar = similarProducts(site, product, listed, 10);
  const pairs = comparisonPartners(site, product, listed, 3).map((partner) => [product, partner] as const);
  // 和品牌列表、品牌页默认列出的款数一致：只算在售的。
  const brandCount = listed.filter((p) => p.brand === product.brand).length;

  return (
    <>
      <ProductStructuredData i18n={i18n} product={product} name={name} answers={answers} />
      <div className="mx-auto max-w-[1168px] px-5 md:px-6">
        <ProductHeader i18n={i18n} product={product} name={name} />
        <div className="mt-6">
          <ProductGallery product={product} name={name} />
        </div>
        <div className="mt-8 grid gap-x-16 lg:mt-10 lg:grid-cols-[minmax(0,1fr)_360px] xl:gap-x-24">
          <div className="min-w-0">
            <section className="pb-8">
              <h2 className="text-[22px] font-semibold tracking-[-0.01em]">{productSubtitle(i18n, product)}</h2>
              <p className="mt-1 text-muted-foreground tabular-nums">{summaryLine(i18n, product)}</p>
              {badge ? <SuperlativeBox i18n={i18n} badge={badge} product={product} population={listed.length} /> : null}
            </section>
            <Block>
              <BrandRow i18n={i18n} product={product} brand={brand} count={brandCount} countryLinked={countryLinked} />
            </Block>
            {highlights.length > 0 ? (
              <Block>
                <ProductHighlights highlights={highlights} />
              </Block>
            ) : null}
            <Block>
              <ProductOverview i18n={i18n} product={product} />
            </Block>
            {hasLineage(lineage) ? (
              <Block>
                <ProductRelations i18n={i18n} product={product} lineage={lineage} />
              </Block>
            ) : null}
            <Block>
              <SpecSections i18n={i18n} product={product} numbering={numbering} population={listed} />
            </Block>
            {answers.length > 0 ? (
              <Block>
                <ProductAnswers i18n={i18n} answers={answers} numbering={numbering} />
              </Block>
            ) : null}
            <Block>
              <SourceList i18n={i18n} numbering={numbering} />
            </Block>
          </div>
          <aside aria-label={i18n.t("product.keySpecs")} className="hidden lg:block">
            <div className="sticky top-28 pb-8">
              <KeyFactsCard i18n={i18n} product={product} />
            </div>
          </aside>
        </div>
      </div>
      <div className="border-t border-border pb-28 lg:pb-16">
        <SimilarProducts product={product} name={name} similar={similar} badges={Object.fromEntries(badges)} />
        <PopularComparisons pairs={pairs} />
      </div>
      <KeyFactsBar i18n={i18n} product={product} className="lg:hidden" />
    </>
  );
}
