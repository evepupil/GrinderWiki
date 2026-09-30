import type { I18n } from "@/lib/i18n/translator";
import { matchesCondition, paramOf, type SiteModel } from "@/lib/site/model";
import { numericSpan, productName } from "./specs";
import type { Product } from "./types";

// 单项排行（功能 10.5，页面约定 B）：只给定了好坏方向的数值参数做榜。
// 做哪几项、分哪几个范围（磨豆机是全部、电动、手摇）、每榜几名，来自站点包的 rankings。

/** 少于 3 款的榜不生成。 */
export const MIN_RANKING_SIZE = 3;

export interface RankingEntry {
  /** 名次；数值相同的并列同一名次。 */
  rank: number;
  product: Product;
  value: number;
}

export interface Ranking {
  slug: string;
  key: string;
  /** 范围编号，例如 all、electric。 */
  scope: string;
  entries: RankingEntry[];
}

function valueFor(product: Product, key: string, better: "higher" | "lower"): number | undefined {
  const span = numericSpan(product, key);
  if (span === undefined) return undefined;
  // 区间值按对它最有利的一端排，例如出粉速度 1.3–2.2 g/s 按 2.2 算。
  return better === "higher" ? span.max : span.min;
}

export function buildRankings(site: SiteModel, products: readonly Product[]): Ranking[] {
  const config = site.display.rankings;
  const rankings: Ranking[] = [];
  for (const metric of config.metrics) {
    const better = paramOf(site, metric.param).better;
    if (better === undefined) continue;
    for (const scope of config.scopes) {
      const scene = scope.scene === undefined ? undefined : site.display.scenes.find((s) => s.id === scope.scene);
      const inScope = scene === undefined ? products : products.filter((p) => matchesCondition(site, p, scene.when));
      const valued = inScope.flatMap((product) => {
        const value = valueFor(product, metric.param, better);
        return value === undefined ? [] : [{ product, value }];
      });
      valued.sort(
        (a, b) =>
          (better === "higher" ? b.value - a.value : a.value - b.value) ||
          productName(a.product).localeCompare(productName(b.product)),
      );
      const top = valued.slice(0, config.size);
      if (top.length < MIN_RANKING_SIZE) continue;
      const entries = top.map((entry, index) => {
        const firstEqual = top.findIndex((other) => other.value === entry.value);
        return { rank: (firstEqual === -1 ? index : firstEqual) + 1, product: entry.product, value: entry.value };
      });
      rankings.push({ slug: `${metric.slug}${scope.suffix}`, key: metric.param, scope: scope.id, entries });
    }
  }
  return rankings;
}

/** 榜单名，例如 Lightest hand grinders。 */
export function rankingTitle(i18n: I18n, ranking: Pick<Ranking, "key" | "scope">): string {
  return i18n.t(["rankings", "titles", ranking.key, ranking.scope]);
}

/** 同一参数的其他范围，加上同一范围的其他参数（功能 4.3）。 */
export function relatedRankings(ranking: Ranking, all: readonly Ranking[]): Ranking[] {
  return all.filter((r) => r.slug !== ranking.slug && (r.key === ranking.key || r.scope === ranking.scope));
}

export function rankingHref(i18n: I18n, ranking: Pick<Ranking, "slug">): string {
  return i18n.path(`/rankings/${ranking.slug}/`);
}
