import type { CatalogQuery, CatalogQueryPlans, CategoryDefinition, SqlPlan } from '../types.js';
import { normalizeQuery } from './normalize.js';

function filtersFor(query: ReturnType<typeof normalizeQuery>): {
  readonly clauses: readonly string[];
  readonly bindings: readonly (string | number | null)[];
} {
  const clauses: string[] = [];
  const bindings: (string | number | null)[] = [];

  if (!query.includeDiscontinued) {
    clauses.push('p.availability = ?');
    bindings.push('available');
  }
  if (query.brands.length > 0) {
    clauses.push(`p.brand IN (${query.brands.map(() => '?').join(', ')})`);
    bindings.push(...query.brands);
  }

  return { clauses, bindings };
}

function whereClause(clauses: readonly string[]): string {
  return clauses.length === 0 ? '' : `\nWHERE ${clauses.join('\n  AND ')}`;
}

export function createQueryPlans(
  input: CatalogQuery,
  category: CategoryDefinition,
): CatalogQueryPlans {
  const query = normalizeQuery(input, category);
  const filters = filtersFor(query);
  const where = whereClause(filters.clauses);
  const offset = (query.page - 1) * query.pageSize;

  const products: SqlPlan = {
    name: 'products',
    sql: `SELECT p.document AS document
FROM products AS p
LEFT JOIN parameters AS sort_parameter
  ON sort_parameter.product_slug = p.slug
  AND sort_parameter.key = ?${where}
ORDER BY COALESCE(sort_parameter.number_value, sort_parameter.range_min) ${query.direction.toUpperCase()} NULLS LAST,
  p.brand ASC,
  p.model ASC,
  p.slug ASC
LIMIT ? OFFSET ?`,
    bindings: [query.sortKey, ...filters.bindings, query.pageSize, offset],
  };

  const count: SqlPlan = {
    name: 'count',
    sql: `SELECT COUNT(*) AS total
FROM products AS p${where}`,
    bindings: filters.bindings,
  };

  return { products, count };
}
