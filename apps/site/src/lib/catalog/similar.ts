import type { I18n } from "@/lib/i18n/translator";
import type { SiteModel } from "@/lib/site/model";
import { enumValue, numericSpan, productName } from "./specs";
import type { Product } from "./types";

// 参数相近的产品和热门对比组合（功能 10.3、8.9、8.11），全部按参数算，不靠人工挑。
// 哪些参数算、各占多大分量，来自站点包的 similarity。

function middle(product: Product, key: string): number | undefined {
  const span = numericSpan(product, key);
  return span === undefined ? undefined : (span.min + span.max) / 2;
}

/** 参数差多远：越小越像。选项不同罚固定分（磨豆机里电动和手摇直接排到最后），数值按差距罚分，缺值罚固定分。 */
export function distance(site: SiteModel, a: Product, b: Product): number {
  const config = site.display.similarity;
  let total = 0;
  for (const option of config.options) {
    if (enumValue(a, option.param) !== enumValue(b, option.param)) total += option.weight;
  }
  for (const number of config.numbers) {
    const va = middle(a, number.param);
    const vb = middle(b, number.param);
    if (va === undefined || vb === undefined) {
      total += number.missing;
    } else {
      total += (number.scale === "log" ? Math.abs(Math.log(va / vb)) : Math.abs(va - vb)) * number.weight;
    }
  }
  return total;
}

function byCloseness(site: SiteModel, product: Product) {
  return (a: Product, b: Product) =>
    distance(site, product, a) - distance(site, product, b) || productName(a).localeCompare(productName(b));
}

export function similarProducts(site: SiteModel, product: Product, pool: readonly Product[], limit: number): Product[] {
  return pool
    .filter((other) => other.slug !== product.slug)
    .sort(byCloseness(site, product))
    .slice(0, limit);
}

const factCount = (product: Product) => Object.keys(product.specs).length;

/** 这款最值得一比的几款：参数最接近，而且两款参数都够全。 */
export function comparisonPartners(site: SiteModel, product: Product, pool: readonly Product[], limit = 3): Product[] {
  const minFacts = site.display.similarity.minFacts;
  if (factCount(product) < minFacts) return [];
  return similarProducts(
    site,
    product,
    pool.filter((other) => factCount(other) >= minFacts),
    limit,
  );
}

/** 全站的热门对比：每款和它最接近的一款组成一对，按接近程度排；每个型号只出现一次，组合更分散。 */
export function popularComparisons(site: SiteModel, pool: readonly Product[], limit: number): [Product, Product][] {
  const candidates = pool.flatMap((product) => {
    const partner = comparisonPartners(site, product, pool, 1)[0];
    if (partner === undefined) return [];
    const pair: [Product, Product] = product.slug < partner.slug ? [product, partner] : [partner, product];
    return [{ pair, score: distance(site, product, partner) }];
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
export function compareHref(i18n: I18n, products: readonly Pick<Product, "slug">[]): string {
  return `${i18n.path("/compare/")}?items=${products.map((p) => p.slug).join(",")}`;
}

/** 对比页下方可以一键加入的型号：和已选任意一款最接近的排前面，已选的不再出现（功能 8.11）。 */
export function suggestionsFor(
  site: SiteModel,
  items: readonly Product[],
  pool: readonly Product[],
  limit: number,
): Product[] {
  const chosen = new Set(items.map((p) => p.slug));
  return pool
    .filter((p) => !chosen.has(p.slug))
    .map((p) => ({ product: p, score: Math.min(...items.map((item) => distance(site, item, p))) }))
    .sort((a, b) => a.score - b.score || productName(a.product).localeCompare(productName(b.product)))
    .slice(0, limit)
    .map((entry) => entry.product);
}
