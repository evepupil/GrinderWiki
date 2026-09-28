"use client";

import { useMemo, useSyncExternalStore } from "react";
import type { Product } from "@/lib/catalog/types";
import { updateUrlSearch, useUrlSearch } from "@/lib/url-state";

/** 最多并排比 4 款（功能 8.1）。 */
export const MAX_ITEMS = 4;

/** 从网址读出要比的产品：只认已收录的型号，去重，最多 4 款（功能 8.7）。 */
export function parseItems(value: string | null, products: readonly Product[]): Product[] {
  const slugs = [...new Set((value ?? "").split(",").map((slug) => slug.trim()))];
  return slugs.flatMap((slug) => products.find((p) => p.slug === slug) ?? []).slice(0, MAX_ITEMS);
}

function writeItems(slugs: readonly string[]) {
  updateUrlSearch((params) => (slugs.length === 0 ? params.delete("items") : params.set("items", slugs.join(","))));
}

export function useCompareItems(products: readonly Product[]) {
  const params = useUrlSearch();
  const items = useMemo(() => parseItems(params.get("items"), products), [params, products]);
  const slugs = items.map((p) => p.slug);
  return {
    items,
    add: (slug: string) => {
      if (!slugs.includes(slug) && slugs.length < MAX_ITEMS) writeItems([...slugs, slug]);
    },
    remove: (slug: string) => writeItems(slugs.filter((s) => s !== slug)),
    replace: (oldSlug: string, newSlug: string) => {
      if (slugs.includes(newSlug)) return;
      writeItems(slugs.map((s) => (s === oldSlug ? newSlug : s)));
    },
  };
}

const noop = () => () => {};

/** 浏览器接管页面后才知道网址里选了哪几款；在那之前显示占位，不闪一下空状态。 */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    noop,
    () => true,
    () => false,
  );
}
