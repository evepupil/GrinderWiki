import type { ParameterPosition, ParameterDistribution } from '../content-types.js';
import type { CategoryDefinition, PublicProduct } from '../types.js';
import { exactNumber, getDriveGroup, numericDefinitions, type DriveGroup } from './common.js';

export interface ProductStatistics {
  readonly positions: Readonly<Record<string, ParameterPosition>>;
  readonly leaders: readonly string[];
}

export interface StatisticsResult {
  readonly distributions: readonly ParameterDistribution[];
  readonly products: ReadonlyMap<string, ProductStatistics>;
}

interface NumericEntry {
  readonly product: PublicProduct;
  readonly value: number;
}

function median(sorted: readonly number[]): number {
  const middle = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    const value = sorted[middle];
    if (value === undefined) throw new Error('Median requires at least one value');
    return value;
  }

  const lower = sorted[middle - 1];
  const upper = sorted[middle];
  if (lower === undefined || upper === undefined) {
    throw new Error('Median requires at least one value');
  }
  return lower / 2 + upper / 2;
}

function makeBins(values: readonly number[], min: number, max: number) {
  const width = (max - min) / 5;
  const boundaries = Array.from({ length: 6 }, (_, index) => {
    if (index === 0) return min;
    if (index === 5) return max;
    return min + width * index;
  });
  const counts = [0, 0, 0, 0, 0];

  for (const value of values) {
    let bin = 2;
    if (min !== max) {
      bin = 4;
      for (let index = 0; index < 4; index += 1) {
        const boundary = boundaries[index + 1];
        if (boundary !== undefined && value < boundary) {
          bin = index;
          break;
        }
      }
    }
    counts[bin] = (counts[bin] ?? 0) + 1;
  }

  return counts.map((count, index) => ({
    min: boundaries[index] ?? min,
    max: boundaries[index + 1] ?? max,
    count,
  }));
}

export function deriveStatistics(
  products: readonly PublicProduct[],
  category: CategoryDefinition,
): StatisticsResult {
  const productStats = new Map<
    string,
    { positions: Record<string, ParameterPosition>; leaders: string[] }
  >();
  for (const product of products) {
    productStats.set(product.slug, { positions: {}, leaders: [] });
  }

  const electric: PublicProduct[] = [];
  const manual: PublicProduct[] = [];
  const hasDriveDefinition = category.parameters.some(
    (parameter) => parameter.key === 'grinder_type',
  );
  for (const product of products) {
    const group = getDriveGroup(product, category);
    if (group === 'electric') electric.push(product);
    if (group === 'manual') manual.push(product);
  }
  const cohorts: readonly {
    readonly group: 'all' | DriveGroup;
    readonly products: readonly PublicProduct[];
  }[] = [
    { group: 'all', products },
    { group: 'electric', products: electric },
    { group: 'manual', products: manual },
  ];

  const distributions: ParameterDistribution[] = [];
  for (const definition of numericDefinitions(category)) {
    for (const cohort of cohorts) {
      const entries: NumericEntry[] = [];
      for (const product of cohort.products) {
        const value = exactNumber(product, definition.key);
        if (value !== null) entries.push({ product, value });
      }
      if (entries.length === 0) continue;

      const sorted = entries.map((entry) => entry.value).sort((left, right) => left - right);
      const min = sorted.at(0);
      const max = sorted.at(-1);
      if (min === undefined || max === undefined) continue;
      distributions.push({
        key: definition.key,
        group: cohort.group,
        count: sorted.length,
        min,
        max,
        median: median(sorted),
        bins: makeBins(sorted, min, max),
      });

      if (cohort.group === 'all' && hasDriveDefinition) continue;
      if (entries.length >= 3 && min < max) {
        const frequencies = new Map<number, number>();
        for (const entry of entries) {
          frequencies.set(entry.value, (frequencies.get(entry.value) ?? 0) + 1);
        }

        const positionsByValue = new Map<number, ParameterPosition>();
        let lowerCount = 0;
        for (const value of [...frequencies.keys()].sort((left, right) => left - right)) {
          const equalCount = frequencies.get(value);
          if (equalCount === undefined) continue;
          positionsByValue.set(value, {
            value,
            min,
            max,
            count: entries.length,
            lowerCount,
            equalCount,
            percentile: ((lowerCount + equalCount / 2) / entries.length) * 100,
          });
          lowerCount += equalCount;
        }
        for (const entry of entries) {
          const stats = productStats.get(entry.product.slug);
          const position = positionsByValue.get(entry.value);
          if (stats !== undefined && position !== undefined) {
            stats.positions[definition.key] = position;
          }
        }
      }

      if (definition.preferredDirection === undefined || entries.length < 3 || min === max) {
        continue;
      }
      const extreme = definition.preferredDirection === 'lower' ? min : max;
      for (const entry of entries) {
        if (entry.value === extreme) {
          productStats.get(entry.product.slug)?.leaders.push(definition.key);
        }
      }
    }
  }

  return {
    distributions,
    products: new Map(
      [...productStats].map(([slug, stats]) => [
        slug,
        { positions: stats.positions, leaders: stats.leaders },
      ]),
    ),
  };
}
