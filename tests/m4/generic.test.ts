import { describe, expect, it } from 'vitest';
import { deriveCatalogContent } from '../../packages/catalog/src/derive/index.js';
import type { CategoryDefinition, PublicProduct } from '../../packages/catalog/src/types.js';
import { expectDefined } from '../m1/helpers.js';
import { fact, M3_CATEGORY, m3Product, toPublicProduct } from '../m3/fixtures.js';

const GENERIC_CATEGORY: CategoryDefinition = {
  ...M3_CATEGORY,
  id: 'generic-tools',
  name: 'Generic tools',
  parameters: M3_CATEGORY.parameters.filter(({ key }) => key !== 'grinder_type'),
  listFields: M3_CATEGORY.listFields.filter((key) => key !== 'grinder_type'),
  requiredFields: M3_CATEGORY.requiredFields.filter((key) => key !== 'grinder_type'),
};

function genericProducts(): readonly PublicProduct[] {
  return [
    { slug: 'generic-a', weight: 500, burrDiameter: 58, power: 180, rpm: 1000, year: 2022 },
    { slug: 'generic-b', weight: 650, burrDiameter: 64, power: 220, rpm: 1200, year: 2023 },
    { slug: 'generic-c', weight: 800, burrDiameter: 70, power: 260, rpm: 1400, year: 2024 },
  ].map(({ slug, weight, burrDiameter, power, rpm, year }) =>
    toPublicProduct(
      m3Product({
        slug,
        brand: 'Generic Works',
        model: slug,
        driveType: 'electric',
        weight,
        extraFacts: {
          burr_diameter: fact(burrDiameter, 'mm'),
          power: fact(power, 'W'),
          rpm: fact(rpm, 'rpm'),
          release_year: fact(year, 'year'),
        },
      }),
    ),
  );
}

function rankingFor(
  products: readonly PublicProduct[],
  category: CategoryDefinition,
  key: string,
  group: 'all' | 'electric' | 'manual',
) {
  return expectDefined(
    deriveCatalogContent(products, category).rankings.find(
      (ranking) => ranking.key === key && ranking.group === group,
    ),
  );
}

describe('M4 generic category derivation', () => {
  it('derives all-group positions, leaders, and related products without duplicate totals', () => {
    const products = genericProducts();
    const derived = deriveCatalogContent(products, GENERIC_CATEGORY);
    const distributionKeys = derived.distributions.map(({ key, group }) => `${key}:${group}`);
    const rankingKeys = derived.rankings.map(({ key, group }) => `${key}:${group}`);

    expect(derived.distributions).toHaveLength(5);
    expect(derived.distributions.every(({ group }) => group === 'all')).toBe(true);
    expect(new Set(distributionKeys).size).toBe(distributionKeys.length);
    expect(derived.rankings).toHaveLength(1);
    expect(derived.rankings[0]).toMatchObject({ key: 'weight', group: 'all' });
    expect(new Set(rankingKeys).size).toBe(rankingKeys.length);

    for (const product of products) {
      const enrichment = expectDefined(derived.products[product.slug]);
      expect(Object.keys(enrichment.positions)).toEqual(
        expect.arrayContaining(['burr_diameter', 'weight', 'power', 'rpm', 'release_year']),
      );
      expect(enrichment.relatedSlugs).toHaveLength(2);
      expect(new Set(enrichment.relatedSlugs).size).toBe(enrichment.relatedSlugs.length);
      expect(enrichment.relatedSlugs).not.toContain(product.slug);
    }
    expect(derived.products['generic-a']?.leaders).toContain('weight');
    expect(derived.products['generic-b']?.leaders).not.toContain('weight');
    expect(derived.products['generic-c']?.leaders).not.toContain('weight');
  });

  it('keeps an unknown grinder type out of typed subgroups', () => {
    const unknownInput = m3Product({ slug: 'unknown-type', driveType: 'electric', weight: 100 });
    const products = [
      toPublicProduct(m3Product({ slug: 'electric-a', driveType: 'electric', weight: 500 })),
      toPublicProduct(m3Product({ slug: 'electric-b', driveType: 'electric', weight: 600 })),
      toPublicProduct(m3Product({ slug: 'electric-c', driveType: 'electric', weight: 700 })),
      toPublicProduct({
        ...unknownInput,
        facts: {
          ...unknownInput.facts,
          grinder_type: fact('unknown'),
        },
      }),
    ];
    const derived = deriveCatalogContent(products, M3_CATEGORY);
    const allRanking = rankingFor(products, M3_CATEGORY, 'weight', 'all');
    const electricRanking = rankingFor(products, M3_CATEGORY, 'weight', 'electric');
    const allDistribution = expectDefined(
      derived.distributions.find(({ key, group }) => key === 'weight' && group === 'all'),
    );
    const electricDistribution = expectDefined(
      derived.distributions.find(({ key, group }) => key === 'weight' && group === 'electric'),
    );

    expect(allRanking.entries).toHaveLength(4);
    expect(allRanking.entries.map(({ slug }) => slug)).toContain('unknown-type');
    expect(electricRanking.entries).toHaveLength(3);
    expect(electricRanking.entries.map(({ slug }) => slug)).not.toContain('unknown-type');
    expect(allDistribution.count).toBe(4);
    expect(electricDistribution.count).toBe(3);
  });
});
