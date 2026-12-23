import { productName } from "./specs";
import type { Product } from "./types";

// 产品的同系列、上一代、下一代与同型号其他版本关系（数据来自主库导出）。
// 只基于已经导出的产品做连接，避免指向不存在的页面。

export interface ProductLineage {
  readonly previous: Product | null;
  readonly next: readonly Product[];
  readonly seriesName: string | null;
  readonly seriesPeers: readonly Product[];
}

function compareNames(a: Product, b: Product): number {
  return productName(a).localeCompare(productName(b), undefined, { numeric: true });
}

function normalizedSeries(product: Product): string | null {
  const value = product.relations?.series?.trim() ?? "";
  return value.length > 0 ? value.toLowerCase() : null;
}

/** 计算一款产品在现有目录里的换代链路和同系列成员。 */
export function lineageOf(product: Product, pool: readonly Product[]): ProductLineage {
  const bySlug = new Map(pool.map((item) => [item.slug, item]));
  const previousSlug = product.relations?.previousSlug ?? null;
  const previous = previousSlug !== null && previousSlug !== product.slug ? (bySlug.get(previousSlug) ?? null) : null;

  const next = pool
    .filter((item) => item.slug !== product.slug && item.relations?.previousSlug === product.slug)
    .sort(compareNames);

  const taken = new Set<string>([product.slug]);
  if (previous !== null) taken.add(previous.slug);
  for (const item of next) taken.add(item.slug);

  const seriesKey = normalizedSeries(product);
  const directVariants = new Set(product.relations?.variantSlugs ?? []);
  const peers: Product[] = [];
  for (const item of pool) {
    if (taken.has(item.slug)) continue;
    const sameSeries = seriesKey !== null && item.brand === product.brand && normalizedSeries(item) === seriesKey;
    const isVariant = directVariants.has(item.slug) || (item.relations?.variantSlugs.includes(product.slug) ?? false);
    if (!sameSeries && !isVariant) continue;
    taken.add(item.slug);
    peers.push(item);
  }
  peers.sort(compareNames);

  const seriesName = product.relations?.series?.trim() || null;
  return { previous, next, seriesName, seriesPeers: peers };
}

export function hasLineage(lineage: ProductLineage): boolean {
  return lineage.previous !== null || lineage.next.length > 0 || lineage.seriesPeers.length > 0;
}
