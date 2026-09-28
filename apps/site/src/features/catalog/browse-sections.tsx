"use client";

import type { ReactNode } from "react";
import { ProductCarousel } from "@/components/catalog/product-carousel";
import { categoryById, MIN_CATEGORY_SIZE, type CategoryId } from "@/lib/catalog/categories";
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
  renderCard: (product: Product, options: { priority: boolean }) => ReactNode;
  onSeeAll: (category: CategoryId, sort: SortId) => void;
}

export function BrowseSections({ products, renderCard, onSeeAll }: BrowseSectionsProps) {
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
    </div>
  );
}
