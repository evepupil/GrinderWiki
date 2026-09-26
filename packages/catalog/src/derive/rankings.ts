import type { RankingDefinition } from '../content-types.js';
import type { CategoryDefinition, PublicProduct } from '../types.js';
import { compareProducts, exactNumber, getDriveGroup, type DriveGroup } from './common.js';

interface RankingEntry {
  readonly product: PublicProduct;
  readonly value: number;
}

export function deriveRankings(
  products: readonly PublicProduct[],
  category: CategoryDefinition,
): readonly RankingDefinition[] {
  const groups: readonly {
    readonly group: 'all' | DriveGroup;
    readonly products: readonly PublicProduct[];
  }[] = [
    { group: 'all', products },
    {
      group: 'electric',
      products: products.filter((product) => getDriveGroup(product, category) === 'electric'),
    },
    {
      group: 'manual',
      products: products.filter((product) => getDriveGroup(product, category) === 'manual'),
    },
  ];
  const rankings: RankingDefinition[] = [];

  for (const definition of category.parameters) {
    if (definition.type !== 'number' || definition.preferredDirection === undefined) continue;

    for (const group of groups) {
      const entries: RankingEntry[] = [];
      for (const product of group.products) {
        const value = exactNumber(product, definition.key);
        if (value !== null) entries.push({ product, value });
      }
      if (entries.length === 0) continue;

      entries.sort((left, right) => {
        const valueOrder =
          definition.preferredDirection === 'lower'
            ? left.value < right.value
              ? -1
              : left.value > right.value
                ? 1
                : 0
            : left.value > right.value
              ? -1
              : left.value < right.value
                ? 1
                : 0;
        return valueOrder || compareProducts(left.product, right.product);
      });

      const selected = entries.slice(0, 20);
      let previousValue: number | null = null;
      let previousRank = 0;
      const rankedEntries = selected.map((entry, index) => {
        const rank = index > 0 && entry.value === previousValue ? previousRank : index + 1;
        previousValue = entry.value;
        previousRank = rank;
        return { slug: entry.product.slug, rank, value: entry.value };
      });
      rankings.push({
        slug: group.group === 'all' ? definition.key : `${definition.key}/${group.group}`,
        key: definition.key,
        group: group.group,
        direction: definition.preferredDirection,
        entries: rankedEntries,
      });
    }
  }

  return rankings;
}
