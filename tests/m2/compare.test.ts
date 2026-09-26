import { describe, expect, it } from 'vitest';
import {
  compareProducts,
  comparisonFromSearch,
  comparisonToSearch,
  normalizeComparison,
} from '../../packages/catalog/src/compare/index.js';
import type { ProductFact, PublicProduct } from '../../packages/catalog/src/types.js';
import { expectDefined, source } from '../m1/helpers.js';
import { COMPARE_CATEGORY, m2Product, publicProduct } from './fixtures.js';

function fact(value: ProductFact['value'], unit: ProductFact['unit']): ProductFact {
  return {
    value,
    unit,
    sources: [source('https://official.example/compare/fact')],
  };
}

function product(
  slug: string,
  overrides: Readonly<Record<string, ProductFact>> = {},
  missing: readonly string[] = [],
): PublicProduct {
  const base = m2Product({
    slug,
    brand: 'Morrow',
    model: slug,
    year: 2024,
    burr: 64,
    weight: 500,
    driveType: 'electric',
    brewMethods: ['espresso', 'filter'],
    stepless: true,
  });
  const facts = Object.fromEntries<ProductFact>(
    Object.entries({ ...base.facts, ...overrides }).filter(([key]) => !missing.includes(key)),
  );
  return publicProduct(base, facts);
}

function comparisonRow(products: readonly PublicProduct[], key: string) {
  const row = compareProducts(products, COMPARE_CATEGORY).rows.find(
    (candidate) => candidate.definition.key === key,
  );
  return expectDefined(row);
}

describe('M2 comparison contract', () => {
  it('treats equally missing values as equal and one missing value as different', () => {
    const bothMissing = comparisonRow(
      [product('first', {}, ['stepless']), product('second', {}, ['stepless'])],
      'stepless',
    );
    expect(bothMissing.facts).toEqual([undefined, undefined]);
    expect(bothMissing.equal).toBe(true);

    const oneMissing = comparisonRow(
      [product('first', {}, ['stepless']), product('second')],
      'stepless',
    );
    expect(oneMissing.equal).toBe(false);
  });

  it('compares multiselect values as sets independent of order and duplicates', () => {
    const left = product('left', {
      brew_methods: fact(['espresso', 'filter'], null),
    });
    const right = product('right', {
      brew_methods: fact(['filter', 'espresso', 'espresso'], null),
    });
    expect(comparisonRow([left, right], 'brew_methods').equal).toBe(true);
  });

  it('marks only a uniquely preferred value for disjoint ranges and leaves overlap or ties undecided', () => {
    const light = product('light', { weight: fact({ min: 400, max: 500 }, 'g') });
    const heavy = product('heavy', { weight: fact({ min: 600, max: 700 }, 'g') });
    expect(comparisonRow([light, heavy], 'weight').preferredSlugs).toEqual(['light']);

    const overlapping = product('overlapping', { weight: fact({ min: 450, max: 650 }, 'g') });
    expect(comparisonRow([light, overlapping], 'weight').preferredSlugs).toEqual([]);

    const same = product('same', { weight: fact({ min: 400, max: 500 }, 'g') });
    const sameRange = product('same-range', { weight: fact({ min: 400, max: 500 }, 'g') });
    expect(comparisonRow([same, sameRange], 'weight').equal).toBe(true);
    expect(comparisonRow([same, sameRange], 'weight').preferredSlugs).toEqual([]);

    const smallBurr = product('small-burr', {
      burr_diameter: fact({ min: 50, max: 60 }, 'mm'),
    });
    const largeBurr = product('large-burr', {
      burr_diameter: fact({ min: 70, max: 80 }, 'mm'),
    });
    expect(comparisonRow([smallBurr, largeBurr], 'burr_diameter').preferredSlugs).toEqual([
      'large-burr',
    ]);
  });

  it('does not assign preference without an explicit direction', () => {
    const slow = product('slow', { rpm: fact(800, 'rpm') });
    const fast = product('fast', { rpm: fact(1600, 'rpm') });
    expect(comparisonRow([slow, fast], 'rpm').preferredSlugs).toEqual([]);
  });

  it('reports signed first-minus-second numeric differences and caps summaries at three', () => {
    const first = product('first', { weight: fact(500, 'g') });
    const second = product('second', { weight: fact(700, 'g') });
    const third = product('third', { weight: fact(300, 'g') });
    const fourth = product('fourth', { weight: fact(900, 'g') });
    const result = compareProducts([first, second, third, fourth], COMPARE_CATEGORY);
    expect(result.summaries).toHaveLength(3);
    expect(result.summaries.every(({ parameterKey }) => parameterKey === 'weight')).toBe(true);
    expect(result.summaries.some(({ difference }) => difference < 0)).toBe(true);
    expect(result.summaries.some(({ difference }) => difference > 0)).toBe(true);
    const possibleDifferences = [-200, 200, -400, 400, -200, -600];
    expect(
      result.summaries.every(({ difference }) => possibleDifferences.includes(difference)),
    ).toBe(true);
  });

  it('normalizes comparison URLs in user order, removes duplicates, and keeps at most four slugs', () => {
    const input = ['third', 'first', 'third', 'invalid slug', 'second', 'fourth', 'fifth'];
    expect(normalizeComparison(input)).toEqual(['third', 'first', 'second', 'fourth']);
    const search = comparisonToSearch(input);
    expect(search).toBe('product=third&product=first&product=second&product=fourth');
    expect(comparisonFromSearch(`?${search}`)).toEqual(['third', 'first', 'second', 'fourth']);
  });

  it('compares no more than the first four products', () => {
    const products = ['one', 'two', 'three', 'four', 'five'].map((slug, index) =>
      product(slug, { weight: fact((index + 1) * 100, 'g') }),
    );
    const result = compareProducts(products, COMPARE_CATEGORY);
    expect(result.rows[0]?.facts).toHaveLength(4);
    expect(
      result.summaries.every(
        ({ firstSlug, secondSlug }) => firstSlug !== 'five' && secondSlug !== 'five',
      ),
    ).toBe(true);
  });
});
