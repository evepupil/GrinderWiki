"use client";

import type { ReactNode } from "react";
import { ComparisonCard } from "@/components/catalog/comparison-card";
import { CountryCard } from "@/components/catalog/country-card";
import { ProductCarousel } from "@/components/catalog/product-carousel";
import { RankingCard } from "@/components/catalog/ranking-card";
import { SectionHeading } from "@/components/catalog/section-heading";
import { categoryById, MIN_CATEGORY_SIZE, type CategoryId } from "@/lib/catalog/categories";
import type { CountryShelf } from "@/lib/catalog/countries";
import type { Ranking } from "@/lib/catalog/rankings";
import { sortProducts, type SortId } from "@/lib/catalog/sort";
import type { Product } from "@/lib/catalog/types";

// 首页默认状态的几组卡片，照 Airbnb 首页按主题分组；每组都由参数算出，不人工挑款。
const SECTIONS: readonly { title: string; category: CategoryId; sort: SortId }[] = [
  { title: "Electric grinders", category: "electric", sort: "burr-desc" },
  { title: "Hand grinders", category: "manual", sort: "weight-asc" },
  { title: "Grinders with a built-in scale", category: "scale", sort: "burr-desc" },
];

const MAX_PER_SECTION = 10;

interface BrowseSectionsProps {
  products: readonly Product[];
  /** 首页上的热门对比入口（功能 1.1、8.9）。 */
  pairs: readonly (readonly [Product, Product])[];
  /** 首页上的单项排行入口（功能 1.1、10.5）。 */
  rankings: readonly Ranking[];
  /** 按品牌所在国家分的入口，只有首页有。 */
  countries: readonly CountryShelf[];
  renderCard: (product: Product, options: { priority: boolean }) => ReactNode;
  onSeeAll: (category: CategoryId, sort: SortId) => void;
}

export function BrowseSections({ products, pairs, rankings, countries, renderCard, onSeeAll }: BrowseSectionsProps) {
  const bySlug = new Map(products.map((product) => [product.slug, product]));
  return (
    <div className="pb-16">
      <h1 className="sr-only">Coffee grinder specifications</h1>
      {SECTIONS.map((section, sectionIndex) => {
        const category = categoryById(section.category);
        const items = sortProducts(products.filter(category.matches), section.sort).slice(0, MAX_PER_SECTION);
        if (items.length < MIN_CATEGORY_SIZE) return null;
        return (
          <ProductCarousel
            key={section.category}
            title={section.title}
            items={items}
            getKey={(product) => product.slug}
            renderItem={(product, index) => renderCard(product, { priority: sectionIndex === 0 && index < 5 })}
            onSeeAll={() => onSeeAll(section.category, section.sort)}
          />
        );
      })}

      {countries.length > 1 ? (
        <section className="mx-auto max-w-[1168px] px-5 pt-8 md:px-6 md:pt-10">
          <SectionHeading title="Browse by country" href="/brands/" className="mb-4" />
          <div className="grid grid-cols-2 gap-x-4 gap-y-8 md:gap-x-5 lg:grid-cols-4">
            {countries.map((country) => (
              <CountryCard
                key={country.code}
                country={country}
                showcase={country.showcase.flatMap((slug) => bySlug.get(slug) ?? [])}
              />
            ))}
          </div>
        </section>
      ) : null}

      {pairs.length > 0 ? (
        <section className="mx-auto max-w-[1168px] px-5 pt-8 md:px-6 md:pt-10">
          <SectionHeading title="Popular comparisons" href="/compare/" className="mb-4" />
          <div className="grid gap-x-5 gap-y-8 sm:grid-cols-2 lg:grid-cols-3">
            {pairs.map((pair) => (
              <ComparisonCard key={`${pair[0].slug}-${pair[1].slug}`} pair={pair} />
            ))}
          </div>
        </section>
      ) : null}

      {rankings.length > 0 ? (
        <section className="mx-auto max-w-[1168px] px-5 pt-8 md:px-6 md:pt-10">
          <SectionHeading title="Rankings" href="/rankings/" className="mb-4" />
          <div className="grid grid-cols-2 gap-x-4 gap-y-8 md:gap-x-5 lg:grid-cols-4">
            {rankings.map((ranking) => (
              <RankingCard key={ranking.slug} ranking={ranking} />
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
