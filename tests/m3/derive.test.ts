import { describe, expect, it } from 'vitest';
import {
  deriveCatalogContent,
  deriveSimilarProductSlugs,
} from '../../packages/catalog/src/derive/index.js';
import type { ParameterPosition } from '../../packages/catalog/src/content-types.js';
import type { CategoryDefinition, ProductFact } from '../../packages/catalog/src/types.js';
import { expectDefined, source, TEST_CATEGORY } from '../m1/helpers.js';
import { fact, M3_CATEGORY, m3Product, SIMILARITY_CATEGORY, toPublicProduct } from './fixtures.js';

function publicInput(input: ReturnType<typeof m3Product>) {
  return toPublicProduct(input);
}

function position(
  derived: ReturnType<typeof deriveCatalogContent>,
  slug: string,
): ParameterPosition {
  return expectDefined(derived.products[slug]?.positions['weight']);
}

describe('M3 derived catalog contract', () => {
  it('counts only exact weights in isolated electric/manual groups and hand-computed bins and positions', () => {
    const weights: (number | { min: number; max: number } | undefined)[] = [
      400,
      500,
      500,
      700,
      undefined,
      900,
      { min: 1000, max: 1100 },
    ];
    const products = weights.map((weight, index) =>
      publicInput(
        m3Product({
          slug: `weight-${String(index + 1)}`,
          brand: `Brand ${String(index + 1)}`,
          model: `Model ${String(index + 1)}`,
          driveType: index < 5 ? 'electric' : 'manual',
          ...(weight === undefined ? { omitFacts: ['weight'] } : { weight }),
        }),
      ),
    );
    const derived = deriveCatalogContent(products, M3_CATEGORY);
    const electric = expectDefined(
      derived.distributions.find(({ key, group }) => key === 'weight' && group === 'electric'),
    );
    const manual = expectDefined(
      derived.distributions.find(({ key, group }) => key === 'weight' && group === 'manual'),
    );

    expect(electric).toMatchObject({
      count: 4,
      min: 400,
      max: 700,
      median: 500,
      bins: [
        { min: 400, max: 460, count: 1 },
        { min: 460, max: 520, count: 2 },
        { min: 520, max: 580, count: 0 },
        { min: 580, max: 640, count: 0 },
        { min: 640, max: 700, count: 1 },
      ],
    });
    expect(manual).toMatchObject({ count: 1, min: 900, max: 900, median: 900 });
    expect(manual.bins.map(({ count }) => count)).toEqual([0, 0, 1, 0, 0]);
    expect(position(derived, 'weight-2')).toMatchObject({
      value: 500,
      lowerCount: 1,
      equalCount: 2,
    });
    expect(position(derived, 'weight-4')).toMatchObject({
      value: 700,
      lowerCount: 3,
      equalCount: 1,
    });
    expect(derived.products['weight-5']?.positions['weight']).toBeUndefined();
    expect(derived.products['weight-7']?.positions['weight']).toBeUndefined();
  });

  it('puts a constant sample in the middle histogram bin and omits its scale positions', () => {
    const products = ['constant-a', 'constant-b', 'constant-c'].map((slug) =>
      publicInput(m3Product({ slug, driveType: 'electric', weight: 500 })),
    );
    const derived = deriveCatalogContent(products, M3_CATEGORY);
    const distribution = expectDefined(
      derived.distributions.find(({ key, group }) => key === 'weight' && group === 'electric'),
    );

    expect(distribution).toMatchObject({ count: 3, min: 500, max: 500, median: 500 });
    expect(distribution.bins.map(({ count }) => count)).toEqual([0, 0, 3, 0, 0]);
    for (const product of products) {
      expect(derived.products[product.slug]?.positions['weight']).toBeUndefined();
      expect(derived.products[product.slug]?.leaders).not.toContain('weight');
    }
  });

  it('gives tied ranks 1, 1, 3 with stable brand/model/slug order and caps rankings at twenty', () => {
    const tied = [
      m3Product({ slug: 'zulu', brand: 'A Brand', model: 'Zulu', weight: 100 }),
      m3Product({ slug: 'beta', brand: 'B Brand', model: 'Beta', weight: 200 }),
      m3Product({ slug: 'alpha', brand: 'A Brand', model: 'Alpha', weight: 100 }),
      m3Product({ slug: 'gamma', brand: 'A Brand', model: 'Gamma', weight: 200 }),
    ].map(publicInput);
    const ranked = deriveCatalogContent(tied, M3_CATEGORY).rankings.find(
      ({ key, group }) => key === 'weight' && group === 'all',
    );
    const reversed = deriveCatalogContent([...tied].reverse(), M3_CATEGORY).rankings.find(
      ({ key, group }) => key === 'weight' && group === 'all',
    );
    const entries = expectDefined(ranked).entries;

    expect(entries).toEqual([
      { slug: 'alpha', rank: 1, value: 100 },
      { slug: 'zulu', rank: 1, value: 100 },
      { slug: 'gamma', rank: 3, value: 200 },
      { slug: 'beta', rank: 3, value: 200 },
    ]);
    expect(entries).toEqual(expectDefined(reversed).entries);

    const twentyFive = Array.from({ length: 25 }, (_, index) =>
      publicInput(
        m3Product({
          slug: `cap-${String(index + 1).padStart(2, '0')}`,
          brand: 'Cap Brand',
          model: `Model ${String(index + 1).padStart(2, '0')}`,
          weight: index + 1,
        }),
      ),
    );
    const capped = expectDefined(
      deriveCatalogContent(twentyFive, M3_CATEGORY).rankings.find(
        ({ key, group }) => key === 'weight' && group === 'all',
      ),
    );
    expect(capped.entries).toHaveLength(20);
    expect(capped.entries.map(({ slug }) => slug)).toEqual(
      Array.from({ length: 20 }, (_, index) => `cap-${String(index + 1).padStart(2, '0')}`),
    );

    const noDirectionCategory = {
      ...M3_CATEGORY,
      parameters: M3_CATEGORY.parameters.map((definition) =>
        definition.key === 'weight'
          ? expectDefined(TEST_CATEGORY.parameters.find(({ key }) => key === 'weight'))
          : definition,
      ),
    };
    expect(deriveCatalogContent(tied, noDirectionCategory).rankings).toEqual([]);
  });

  it('does not infer country without evidence and leaves explicitly unknown countries empty', () => {
    const noBrandEvidence = m3Product({ slug: 'no-brand-evidence', brand: 'No Record' });
    const unknownCountry = {
      ...m3Product({ slug: 'unknown-country', brand: 'Unknown Country' }),
      brandInfo: {
        website: 'https://unknown.example',
        country: null,
        source: source('https://unknown.example/about'),
      },
    };
    const knownCountry = {
      ...m3Product({ slug: 'known-country', brand: 'Known Country' }),
      brandInfo: {
        website: 'https://known.example',
        country: 'Denmark',
        source: source('https://known.example/about'),
      },
    };
    const brands = deriveCatalogContent(
      [noBrandEvidence, unknownCountry, knownCountry].map(publicInput),
      M3_CATEGORY,
    ).brands;

    expect(brands.find(({ name }) => name === 'No Record')).toMatchObject({
      country: null,
      source: null,
    });
    expect(brands.find(({ name }) => name === 'Unknown Country')?.country).toBeNull();
    expect(brands.find(({ name }) => name === 'Known Country')?.country).toBe('Denmark');
  });

  it('excludes text and ranges from comparisons, keeps zero-span scores finite, caps at three, and excludes other drive types', () => {
    const target = m3Product({
      slug: 'target',
      driveType: 'electric',
      weight: 100,
      extraFacts: {
        adjustment: fact('stepped'),
        finish: fact('black'),
      },
    });
    const exact = m3Product({
      slug: 'a-exact',
      driveType: 'electric',
      weight: 100,
      extraFacts: { adjustment: fact('stepped'), finish: fact('black') },
    });
    const rangeAndText = m3Product({
      slug: 'b-range-text',
      driveType: 'electric',
      weight: { min: 100, max: 200 },
      extraFacts: { adjustment: fact('stepped'), finish: fact('silver') },
    });
    const extraExact = m3Product({
      slug: 'c-exact',
      driveType: 'electric',
      weight: 100,
      extraFacts: { adjustment: fact('stepped'), finish: fact('black') },
    });
    const fourthExact = m3Product({
      slug: 'd-exact',
      driveType: 'electric',
      weight: 100,
      extraFacts: { adjustment: fact('stepped'), finish: fact('black') },
    });
    const differentValues = m3Product({
      slug: 'e-different-values',
      driveType: 'electric',
      weight: 300,
      extraFacts: {
        burr_diameter: fact(80, 'mm'),
        power: fact(500, 'W'),
        rpm: fact(1800, 'rpm'),
        adjustment: fact('stepless'),
        finish: fact('white'),
      },
    });
    const otherDrive = m3Product({
      slug: 'other-drive',
      driveType: 'manual',
      weight: 100,
      extraFacts: { adjustment: fact('stepped'), finish: fact('black') },
    });
    const results = deriveSimilarProductSlugs(
      [target, exact, rangeAndText, extraExact, fourthExact, differentValues, otherDrive].map(
        publicInput,
      ),
      SIMILARITY_CATEGORY,
    );

    expect(results['target']).toEqual(['a-exact', 'b-range-text', 'c-exact']);
    expect(Object.values(results).flat()).not.toContain('other-drive');
    expect(results['target']).not.toContain('d-exact');
    expect(results['target']).not.toContain('e-different-values');

    const zeroSpanProducts = ['zero-target', 'zero-c', 'zero-a', 'zero-b'].map((slug) =>
      publicInput(
        m3Product({
          slug,
          driveType: 'electric',
          weight: 500,
          extraFacts: { adjustment: fact('stepped'), finish: fact('black') },
        }),
      ),
    );
    const zeroSpanResult = deriveSimilarProductSlugs(zeroSpanProducts, SIMILARITY_CATEGORY);
    expect(zeroSpanResult['zero-target']).toEqual(['zero-a', 'zero-b', 'zero-c']);
    expect(JSON.stringify(zeroSpanResult)).not.toContain('null');
  });

  it('requires five facts and three shared comparable parameters apart from drive type', () => {
    const driveDefinition = expectDefined(
      M3_CATEGORY.parameters.find(({ key }) => key === 'grinder_type'),
    );
    const sparseCategory: CategoryDefinition = {
      ...M3_CATEGORY,
      parameters: [
        driveDefinition,
        ...['a', 'b', 'c', 'd', 'e', 'f'].map((key) => ({
          key,
          label: key,
          description: key,
          group: 'design',
          type: 'number' as const,
          unit: 'g' as const,
          options: [],
          sortable: false,
        })),
      ],
    };
    const makeSparse = (slug: string, keys: readonly string[]) => {
      const base = m3Product({ slug });
      const facts: Record<string, ProductFact> = { grinder_type: fact('electric') };
      keys.forEach((key, index) => {
        facts[key] = fact(index + 1, 'g');
      });
      return toPublicProduct({ ...base, facts });
    };
    const target = makeSparse('sparse-target', ['a', 'b', 'c', 'd']);
    const onlyTwoCommon = makeSparse('only-two-common', ['a', 'b', 'e', 'f']);
    const tooFewFacts = makeSparse('too-few-facts', ['a', 'b', 'c']);

    expect(Object.keys(target.facts)).toHaveLength(5);
    expect(Object.keys(onlyTwoCommon.facts)).toHaveLength(5);
    expect(Object.keys(tooFewFacts.facts)).toHaveLength(4);
    const results = deriveSimilarProductSlugs([target, onlyTwoCommon, tooFewFacts], sparseCategory);
    expect(results['sparse-target']).toEqual([]);
    expect(results['too-few-facts']).not.toContain('sparse-target');
  });
});
