import type { CategoryDefinition, SqlPlan } from '@wiki-forge/catalog';
import {
  createFacetPlans,
  createProductsBySlugPlan,
  createQueryPlans,
  normalizeQuery,
} from '@wiki-forge/catalog';
import type { QueryCase } from '../contracts.js';
import { BRANDS, generateCatalogProduct } from './fixture.js';

/** Exactly the seven scenarios required by the M2 large-catalog verification. */
export type ScenarioId =
  | 'unique-model-alias-fts'
  | 'hyphen-variant'
  | 'brand-weight-range-electric'
  | 'multiselect-false-excludes-missing'
  | 'count'
  | 'facet'
  | 'products-by-slug';

export interface ScenarioDefinition {
  readonly id: ScenarioId;
  readonly title: string;
  readonly selective: boolean;
}

export const SCENARIOS: readonly ScenarioDefinition[] = [
  {
    id: 'unique-model-alias-fts',
    title: 'Unique model and alias full-text search',
    selective: true,
  },
  {
    id: 'hyphen-variant',
    title: 'Hyphen and spacing variants hit the normalized alias index',
    selective: true,
  },
  {
    id: 'brand-weight-range-electric',
    title: 'Brand plus weight range plus electric drive',
    selective: true,
  },
  {
    id: 'multiselect-false-excludes-missing',
    title: 'Multiselect plus explicit false excludes missing values',
    selective: true,
  },
  { id: 'count', title: 'Count for the combined conditions', selective: false },
  { id: 'facet', title: 'Facet counts for brand and options', selective: false },
  { id: 'products-by-slug', title: 'Fetch four products by slug', selective: true },
];

export interface ScenarioPlan {
  readonly id: ScenarioId;
  readonly title: string;
  readonly selective: boolean;
  /** The catalog plan executed unchanged on both the native and browser engines. */
  readonly statement: SqlPlan;
}

export interface ScenarioInputs {
  readonly category: CategoryDefinition;
  readonly uniqueModel: string;
  readonly uniqueAlias: string;
  readonly uniqueSlug: string;
  readonly hyphenSearch: string;
  readonly hyphenSearchVariant: string;
  readonly brand: string;
  readonly brandWeightMin: number;
  readonly brandWeightMax: number;
  readonly slugList: readonly string[];
}

/** Derives fixture-backed inputs so the seven scenarios always have real rows to hit. */
export function deriveScenarioInputs(
  category: CategoryDefinition,
  rowCount: number,
): ScenarioInputs {
  const first = generateCatalogProduct(1);
  let hyphenId: number | undefined;
  for (let id = 1; id <= rowCount; id += 1) {
    const product = generateCatalogProduct(id);
    if (
      hyphenId === undefined &&
      product.brand === first.brand &&
      product.grinderType === 'electric' &&
      product.weightG >= 2100 &&
      product.weightG <= 2500
    ) {
      hyphenId = id;
      break;
    }
  }
  const hyphenProduct = generateCatalogProduct(hyphenId ?? 1);
  const brandProduct = generateCatalogProduct(2);
  const slugList = [1, 2, 3, 4].map((id) => generateCatalogProduct(id).slug);

  return {
    category,
    uniqueModel: first.model,
    uniqueAlias: first.aliases[0] ?? first.model,
    uniqueSlug: first.slug,
    // Same identifier written with and without the hyphen; both normalize to the alias.
    hyphenSearch: hyphenProduct.model,
    hyphenSearchVariant: hyphenProduct.aliases[0] ?? hyphenProduct.model,
    brand: brandProduct.brand,
    brandWeightMin: 1800,
    brandWeightMax: 4400,
    slugList,
  };
}

function compactSql(sql: string): string {
  return sql.trim().replace(/\s+/gu, ' ');
}

function queryCaseFromPlan(plan: SqlPlan): QueryCase {
  return {
    name: plan.name,
    sql: compactSql(plan.sql),
    bindings: [...plan.bindings],
    selective: true,
  };
}

export function buildScenarioPlans(inputs: ScenarioInputs): readonly ScenarioPlan[] {
  const { category } = inputs;

  const combinedQuery = {
    brands: [inputs.brand],
    includeDiscontinued: true,
    sortKey: 'weight',
    direction: 'asc' as const,
    page: 1,
    pageSize: 12,
    ranges: { weight: { min: inputs.brandWeightMin, max: inputs.brandWeightMax } },
    selections: { grinder_type: ['electric'] },
  };
  const combinedPlans = createQueryPlans(combinedQuery, category);
  const countPlan = combinedPlans.count;

  const selectionQuery = {
    brands: [],
    includeDiscontinued: true,
    sortKey: 'release_year',
    direction: 'asc' as const,
    page: 1,
    pageSize: 12,
    selections: { brew_methods: ['espresso'] },
    flags: { scale_dosing: false },
  };
  const selectionPlans = createQueryPlans(selectionQuery, category);

  const ftsQuery = {
    brands: [],
    includeDiscontinued: true,
    sortKey: 'release_year',
    direction: 'asc' as const,
    page: 1,
    pageSize: 12,
    search: inputs.uniqueModel,
  };
  const ftsPlans = createQueryPlans(ftsQuery, category);

  const hyphenPlans = createQueryPlans(hyphenQuery(inputs.hyphenSearch), category);

  const facetPlans = createFacetPlans(
    combinedQuery,
    category,
    BRANDS.map((brand) => brand.name),
  );
  const brandFacet = facetPlans.find((plan) => plan.key === 'brand') ?? facetPlans[0];
  if (brandFacet === undefined) throw new Error('createFacetPlans returned no facet plan');

  return [
    {
      id: 'unique-model-alias-fts',
      title: SCENARIOS[0]?.title ?? '',
      selective: true,
      statement: ftsPlans.products,
    },
    {
      id: 'hyphen-variant',
      title: SCENARIOS[1]?.title ?? '',
      selective: true,
      statement: hyphenPlans.products,
    },
    {
      id: 'brand-weight-range-electric',
      title: SCENARIOS[2]?.title ?? '',
      selective: true,
      statement: combinedPlans.products,
    },
    {
      id: 'multiselect-false-excludes-missing',
      title: SCENARIOS[3]?.title ?? '',
      selective: true,
      statement: selectionPlans.products,
    },
    {
      id: 'count',
      title: SCENARIOS[4]?.title ?? '',
      selective: false,
      statement: countPlan,
    },
    {
      id: 'facet',
      title: SCENARIOS[5]?.title ?? '',
      selective: false,
      statement: brandFacet,
    },
    {
      id: 'products-by-slug',
      title: SCENARIOS[6]?.title ?? '',
      selective: true,
      statement: createProductsBySlugPlan(inputs.slugList),
    },
  ];
}

export function toQueryCase(plan: ScenarioPlan): QueryCase {
  return queryCaseFromPlan(plan.statement);
}

function hyphenQuery(search: string): Parameters<typeof createQueryPlans>[0] {
  return {
    brands: [],
    includeDiscontinued: true,
    sortKey: 'release_year',
    direction: 'asc',
    page: 1,
    pageSize: 12,
    search,
  };
}

/**
 * Both writings of the same identifier: with the hyphen and as the unhyphenated alias.
 * The M2 contract requires both to resolve to the same product through the normalized index.
 */
export function buildHyphenVariantCases(inputs: ScenarioInputs): {
  readonly hyphen: QueryCase;
  readonly plain: QueryCase;
} {
  return {
    hyphen: queryCaseFromPlan(
      createQueryPlans(hyphenQuery(inputs.hyphenSearch), inputs.category).products,
    ),
    plain: queryCaseFromPlan(
      createQueryPlans(hyphenQuery(inputs.hyphenSearchVariant), inputs.category).products,
    ),
  };
}

export { normalizeQuery };
