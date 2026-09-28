import { enumValue, numericSpan, productName } from "./specs";
import type { Product } from "./types";

// 参数相近的产品和热门对比组合（功能 10.3、8.9、8.11），全部按参数算，不靠人工挑。

/** 两款都要至少有这么多项参数，才推荐成对比组合。 */
export const MIN_FACTS_FOR_COMPARISON = 8;

function middle(product: Product, key: string): number | undefined {
  const span = numericSpan(product, key);
  return span === undefined ? undefined : (span.min + span.max) / 2;
}

/** 参数差多远：越小越像。类型不同（电动和手摇）直接排到最后。 */
export function distance(a: Product, b: Product): number {
  let total = 0;
  if (enumValue(a, "grinder_type") !== enumValue(b, "grinder_type")) total += 100;
  if (enumValue(a, "burr_shape") !== enumValue(b, "burr_shape")) total += 2;
  if (enumValue(a, "adjustment") !== enumValue(b, "adjustment")) total += 0.5;

  const burrA = middle(a, "burr_diameter");
  const burrB = middle(b, "burr_diameter");
  total += burrA !== undefined && burrB !== undefined ? Math.abs(burrA - burrB) / 8 : 1.5;

  const weightA = middle(a, "weight");
  const weightB = middle(b, "weight");
  total += weightA !== undefined && weightB !== undefined ? Math.abs(Math.log(weightA / weightB)) * 3 : 1.5;
  return total;
}

function byCloseness(product: Product) {
  return (a: Product, b: Product) =>
    distance(product, a) - distance(product, b) || productName(a).localeCompare(productName(b));
}

export function similarProducts(product: Product, pool: readonly Product[], limit: number): Product[] {
  return pool
    .filter((other) => other.slug !== product.slug)
    .sort(byCloseness(product))
    .slice(0, limit);
}

const factCount = (product: Product) => Object.keys(product.specs).length;

/** 这款最值得一比的几款：参数最接近，而且两款参数都够全。 */
export function comparisonPartners(product: Product, pool: readonly Product[], limit = 3): Product[] {
  if (factCount(product) < MIN_FACTS_FOR_COMPARISON) return [];
  return similarProducts(
    product,
    pool.filter((other) => factCount(other) >= MIN_FACTS_FOR_COMPARISON),
    limit,
  );
}

/** 全站的热门对比：每款和它最接近的一款组成一对，按接近程度排；每个型号只出现一次，组合更分散。 */
export function popularComparisons(pool: readonly Product[], limit: number): [Product, Product][] {
  const candidates = pool.flatMap((product) => {
    const partner = comparisonPartners(product, pool, 1)[0];
    if (partner === undefined) return [];
    const pair: [Product, Product] = product.slug < partner.slug ? [product, partner] : [partner, product];
    return [{ pair, score: distance(product, partner) }];
  });
  candidates.sort((a, b) => a.score - b.score || a.pair[0].slug.localeCompare(b.pair[0].slug));
  const used = new Set<string>();
  const result: [Product, Product][] = [];
  for (const { pair } of candidates) {
    if (result.length >= limit) break;
    if (used.has(pair[0].slug) || used.has(pair[1].slug)) continue;
    used.add(pair[0].slug);
    used.add(pair[1].slug);
    result.push(pair);
  }
  return result;
}

/** 对比页网址。 */
export function compareHref(products: readonly Pick<Product, "slug">[]): string {
  return `/compare/?items=${products.map((p) => p.slug).join(",")}`;
}

/** 对比页下方可以一键加入的型号：和已选任意一款最接近的排前面，已选的不再出现（功能 8.11）。 */
export function suggestionsFor(items: readonly Product[], pool: readonly Product[], limit: number): Product[] {
  const chosen = new Set(items.map((p) => p.slug));
  return pool
    .filter((p) => !chosen.has(p.slug))
    .map((p) => ({ product: p, score: Math.min(...items.map((item) => distance(item, p))) }))
    .sort((a, b) => a.score - b.score || productName(a.product).localeCompare(productName(b.product)))
    .slice(0, limit)
    .map((entry) => entry.product);
}
