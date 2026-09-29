import { categoryById } from "./categories";
import { parameterDef } from "./parameters";
import { numericSpan, productName } from "./specs";
import type { Product } from "./types";

// 单项排行（功能 10.5，页面约定 B）：只给定了好坏方向的数值参数做榜；
// 每个参数一个总榜，加电动、手摇各一个，每榜前 20 名。

export type RankingScope = "all" | "electric" | "manual";

interface Metric {
  key: string;
  slug: string;
  titles: Record<RankingScope, string>;
}

const METRICS: readonly Metric[] = [
  {
    key: "burr_diameter",
    slug: "largest-burrs",
    titles: {
      all: "Grinders with the largest burrs",
      electric: "Electric grinders with the largest burrs",
      manual: "Hand grinders with the largest burrs",
    },
  },
  {
    key: "weight",
    slug: "lightest",
    titles: { all: "Lightest grinders", electric: "Lightest electric grinders", manual: "Lightest hand grinders" },
  },
  {
    key: "capacity",
    slug: "biggest-hopper",
    titles: {
      all: "Grinders with the biggest hoppers",
      electric: "Electric grinders with the biggest hoppers",
      manual: "Hand grinders with the biggest hoppers",
    },
  },
  {
    key: "grind_speed",
    slug: "fastest",
    titles: { all: "Fastest grinders", electric: "Fastest electric grinders", manual: "Fastest hand grinders" },
  },
];

export const RANKING_SIZE = 20;
/** 少于 3 款的榜不生成。 */
export const MIN_RANKING_SIZE = 3;

const SCOPES: readonly RankingScope[] = ["all", "electric", "manual"];
const SCOPE_SUFFIX: Record<RankingScope, string> = { all: "", electric: "-electric", manual: "-hand" };

export interface RankingEntry {
  /** 名次；数值相同的并列同一名次。 */
  rank: number;
  product: Product;
  value: number;
}

export interface Ranking {
  slug: string;
  key: string;
  scope: RankingScope;
  title: string;
  entries: RankingEntry[];
}

function valueFor(product: Product, key: string, better: "higher" | "lower"): number | undefined {
  const span = numericSpan(product, key);
  if (span === undefined) return undefined;
  // 区间值按对它最有利的一端排，例如出粉速度 1.3–2.2 g/s 按 2.2 算。
  return better === "higher" ? span.max : span.min;
}

export function buildRankings(products: readonly Product[]): Ranking[] {
  const rankings: Ranking[] = [];
  for (const metric of METRICS) {
    const better = parameterDef(metric.key)?.better;
    if (better === undefined) continue;
    for (const scope of SCOPES) {
      const inScope = scope === "all" ? products : products.filter(categoryById(scope).matches);
      const valued = inScope.flatMap((product) => {
        const value = valueFor(product, metric.key, better);
        return value === undefined ? [] : [{ product, value }];
      });
      valued.sort(
        (a, b) =>
          (better === "higher" ? b.value - a.value : a.value - b.value) ||
          productName(a.product).localeCompare(productName(b.product)),
      );
      const top = valued.slice(0, RANKING_SIZE);
      if (top.length < MIN_RANKING_SIZE) continue;
      const entries = top.map((entry, index) => {
        const firstEqual = top.findIndex((other) => other.value === entry.value);
        return { rank: (firstEqual === -1 ? index : firstEqual) + 1, product: entry.product, value: entry.value };
      });
      rankings.push({
        slug: `${metric.slug}${SCOPE_SUFFIX[scope]}`,
        key: metric.key,
        scope,
        title: metric.titles[scope],
        entries,
      });
    }
  }
  return rankings;
}

/** 同一参数的其他范围，加上同一范围的其他参数（功能 4.3）。 */
export function relatedRankings(ranking: Ranking, all: readonly Ranking[]): Ranking[] {
  return all.filter((r) => r.slug !== ranking.slug && (r.key === ranking.key || r.scope === ranking.scope));
}

export function rankingHref(ranking: Pick<Ranking, "slug">): string {
  return `/rankings/${ranking.slug}/`;
}
