import type { CategoryDefinition, PublicProduct } from '../types.js';
import { compareProducts, exactNumber, getDriveGroup, type ProductGroup } from './common.js';

type ComparableValue = number | string | boolean;

interface NumericRange {
  readonly min: number;
  readonly max: number;
}

interface ProductProfile {
  readonly product: PublicProduct;
  readonly group: ProductGroup | null;
  readonly factCount: number;
  readonly values: ReadonlyMap<string, ComparableValue>;
}

interface SimilarCandidate {
  readonly product: PublicProduct;
  readonly difference: number;
}

function normalizedDifference(left: number, right: number, range: NumericRange): number {
  if (range.min === range.max) return 0;
  const span = range.max - range.min;
  if (Number.isFinite(span)) return Math.abs(left - right) / span;

  const scale = Math.max(Math.abs(range.min), Math.abs(range.max));
  const normalizedSpan = range.max / scale - range.min / scale;
  return Math.abs(left / scale - right / scale) / normalizedSpan;
}

function makeProfiles(products: readonly PublicProduct[], category: CategoryDefinition) {
  const definitions = category.parameters.filter((parameter) => parameter.key !== 'grinder_type');
  const profiles: ProductProfile[] = products.map((product) => {
    const values = new Map<string, ComparableValue>();
    for (const definition of definitions) {
      const value = product.facts[definition.key]?.value;
      if (definition.type === 'number') {
        const exact = exactNumber(product, definition.key);
        if (exact !== null) values.set(definition.key, exact);
      } else if (definition.type === 'enum' && typeof value === 'string') {
        values.set(definition.key, value);
      } else if (definition.type === 'boolean' && typeof value === 'boolean') {
        values.set(definition.key, value);
      }
    }
    return {
      product,
      group: getDriveGroup(product, category),
      factCount: Object.keys(product.facts).length,
      values,
    };
  });

  const numericRanges = new Map<ProductGroup, Map<string, NumericRange>>([
    ['all', new Map()],
    ['electric', new Map()],
    ['manual', new Map()],
  ]);
  for (const profile of profiles) {
    if (profile.group === null) continue;
    const groupRanges = numericRanges.get(profile.group);
    if (groupRanges === undefined) continue;
    for (const [key, value] of profile.values) {
      if (typeof value !== 'number') continue;
      const range = groupRanges.get(key);
      groupRanges.set(
        key,
        range === undefined
          ? { min: value, max: value }
          : { min: Math.min(range.min, value), max: Math.max(range.max, value) },
      );
    }
  }

  return { definitions, profiles, numericRanges };
}

function relatedSlugsFor(
  target: ProductProfile,
  profiles: readonly ProductProfile[],
  definitions: CategoryDefinition['parameters'],
  numericRanges: ReadonlyMap<ProductGroup, ReadonlyMap<string, NumericRange>>,
): readonly string[] {
  if (target.group === null || target.factCount < 5) return [];
  const candidates: SimilarCandidate[] = [];

  for (const candidate of profiles) {
    if (
      candidate.product.slug === target.product.slug ||
      candidate.group !== target.group ||
      candidate.factCount < 5
    ) {
      continue;
    }

    let differenceTotal = 0;
    let comparableCount = 0;
    for (const definition of definitions) {
      const left = target.values.get(definition.key);
      const right = candidate.values.get(definition.key);
      if (left === undefined || right === undefined) continue;

      if (definition.type === 'number' && typeof left === 'number' && typeof right === 'number') {
        const range = numericRanges.get(target.group)?.get(definition.key);
        if (range === undefined) continue;
        differenceTotal += normalizedDifference(left, right, range);
        comparableCount += 1;
      } else if (
        (definition.type === 'enum' && typeof left === 'string' && typeof right === 'string') ||
        (definition.type === 'boolean' && typeof left === 'boolean' && typeof right === 'boolean')
      ) {
        differenceTotal += left === right ? 0 : 1;
        comparableCount += 1;
      }
    }

    if (comparableCount >= 3) {
      candidates.push({
        product: candidate.product,
        difference: differenceTotal / comparableCount,
      });
    }
  }

  candidates.sort((left, right) => {
    if (left.difference !== right.difference) {
      return left.difference < right.difference ? -1 : 1;
    }
    return compareProducts(left.product, right.product);
  });
  return candidates.slice(0, 3).map((candidate) => candidate.product.slug);
}

export function deriveSimilarProductSlugs(
  products: readonly PublicProduct[],
  category: CategoryDefinition,
): Readonly<Record<string, readonly string[]>> {
  const { definitions, profiles, numericRanges } = makeProfiles(products, category);
  const result: Record<string, readonly string[]> = {};
  for (const profile of profiles) {
    result[profile.product.slug] = relatedSlugsFor(profile, profiles, definitions, numericRanges);
  }
  return result;
}
