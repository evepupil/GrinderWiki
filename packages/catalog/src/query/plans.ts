import type {
  CatalogQuery,
  CatalogQueryPlans,
  CategoryDefinition,
  FacetPlan,
  SqlPlan,
} from '../types.js';
import { createFilterWhere, createFacetPlan } from './filters.js';
import { normalizeQuery } from './normalize.js';

export function createQueryPlans(
  input: CatalogQuery,
  category: CategoryDefinition,
): CatalogQueryPlans {
  const query = normalizeQuery(input, category);
  const filters = createFilterWhere(query, category);
  const offset = (query.page - 1) * query.pageSize;

  const products: SqlPlan = {
    name: 'products',
    sql: `WITH page AS MATERIALIZED (
  SELECT p.slug, p.brand, p.model,
    COALESCE(sort_parameter.number_value, sort_parameter.range_min) AS sort_value
FROM products AS p INDEXED BY products_lookup_idx
LEFT JOIN parameters AS sort_parameter INDEXED BY parameters_product_key_values_idx
  ON sort_parameter.product_slug = p.slug
  AND sort_parameter.key = ?${filters.sql}
ORDER BY COALESCE(sort_parameter.number_value, sort_parameter.range_min) ${query.direction.toUpperCase()} NULLS LAST,
  p.brand ASC,
  p.model ASC,
  p.slug ASC
LIMIT ? OFFSET ?
)
SELECT p.document AS document
FROM page
JOIN products AS p ON p.slug = page.slug
ORDER BY page.sort_value ${query.direction.toUpperCase()} NULLS LAST,
  page.brand ASC,
  page.model ASC,
  page.slug ASC`,
    bindings: [query.sortKey, ...filters.bindings, query.pageSize, offset],
  };

  const count: SqlPlan = {
    name: 'count',
    sql: `SELECT COUNT(*) AS total
FROM products AS p INDEXED BY products_lookup_idx${filters.sql}`,
    bindings: filters.bindings,
  };

  return { products, count };
}

export function createFacetPlans(
  input: CatalogQuery,
  category: CategoryDefinition,
  brands: readonly string[],
): FacetPlan[] {
  const query = normalizeQuery(input, category);
  const plans: FacetPlan[] = [];
  const brandPlan = createFacetPlan(query, category, 'brand', brands);
  if (brandPlan !== null) plans.push(brandPlan);

  for (const definition of category.parameters) {
    if (
      definition.type !== 'boolean' &&
      definition.type !== 'enum' &&
      definition.type !== 'multiselect'
    ) {
      continue;
    }
    const plan = createFacetPlan(query, category, definition.key, brands);
    if (plan !== null) plans.push(plan);
  }
  return plans;
}
