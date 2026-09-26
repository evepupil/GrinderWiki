import type { CatalogQuery, CategoryDefinition, FacetPlan } from '../types.js';
import { normalizeSearchName, searchTokens } from './normalize.js';

export interface FilterWhere {
  readonly sql: string;
  readonly bindings: readonly (string | number | null)[];
}

interface FilterOptions {
  readonly excludeKey?: string;
}

function placeholders(count: number): string {
  return Array.from({ length: count }, () => '?').join(', ');
}

export function searchCondition(text: string): FilterWhere | null {
  const normalized = normalizeSearchName(text);
  const tokens = searchTokens(text);
  if (normalized.length === 0 && tokens.length === 0) return null;

  const alternatives: string[] = [];
  const bindings: (string | number | null)[] = [];
  if (tokens.length > 0) {
    const ftsQuery = tokens.map((token) => `"${token.replaceAll('"', '""')}"*`).join(' AND ');
    alternatives.push('p.slug IN (SELECT slug FROM products_fts WHERE products_fts MATCH ?)');
    bindings.push(ftsQuery);
  }
  if (normalized.length > 0) {
    alternatives.push(`p.slug IN (
      SELECT product_slug
      FROM product_names
      WHERE normalized >= ? AND normalized < ?
    )`);
    bindings.push(normalized, `${normalized}\uffff`);
  }
  return { sql: `(${alternatives.join(' OR ')})`, bindings };
}

export function createFilterWhere(
  query: CatalogQuery,
  category: CategoryDefinition,
  options: FilterOptions = {},
): FilterWhere {
  const clauses: string[] = [];
  const bindings: (string | number | null)[] = [];
  const definitions = new Map(category.parameters.map((parameter) => [parameter.key, parameter]));

  if (!query.includeDiscontinued) {
    clauses.push('p.availability = ?');
    bindings.push('available');
  }
  if (options.excludeKey !== 'brand' && query.brands.length > 0) {
    clauses.push(`p.brand IN (${placeholders(query.brands.length)})`);
    bindings.push(...query.brands);
  }

  let aliasIndex = 0;
  for (const [key, range] of Object.entries(query.ranges ?? {}).sort(([left], [right]) =>
    left.localeCompare(right),
  )) {
    if (key === options.excludeKey || definitions.get(key)?.type !== 'number') continue;
    const alias = `range_filter_${String(aliasIndex)}`;
    aliasIndex += 1;
    const rangeConditions = [`${alias}.key = ?`];
    bindings.push(key);
    if (range.min !== undefined) {
      rangeConditions.push(`COALESCE(${alias}.range_max, ${alias}.number_value) >= ?`);
      bindings.push(range.min);
    }
    if (range.max !== undefined) {
      rangeConditions.push(`COALESCE(${alias}.range_min, ${alias}.number_value) <= ?`);
      bindings.push(range.max);
    }
    clauses.push(`p.slug IN (
      SELECT ${alias}.product_slug
      FROM parameters AS ${alias}
      WHERE ${rangeConditions.join(' AND ')}
    )`);
  }

  for (const [key, values] of Object.entries(query.selections ?? {}).sort(([left], [right]) =>
    left.localeCompare(right),
  )) {
    const definition = definitions.get(key);
    if (
      key === options.excludeKey ||
      (definition?.type !== 'enum' && definition?.type !== 'multiselect') ||
      values.length === 0
    ) {
      continue;
    }
    clauses.push(`p.slug IN (
      SELECT selected_option.product_slug
      FROM parameter_options AS selected_option
      WHERE selected_option.key = ?
        AND selected_option.value IN (${placeholders(values.length)})
    )`);
    bindings.push(key, ...values);
  }

  for (const [key, value] of Object.entries(query.flags ?? {}).sort(([left], [right]) =>
    left.localeCompare(right),
  )) {
    if (key === options.excludeKey || definitions.get(key)?.type !== 'boolean') continue;
    clauses.push(`p.slug IN (
      SELECT boolean_option.product_slug
      FROM parameter_options AS boolean_option
      WHERE boolean_option.key = ?
        AND boolean_option.value IN (?, ?)
    )`);
    bindings.push(key, ...(value ? ['true', '1'] : ['false', '0']));
  }

  if (query.search !== undefined) {
    const condition = searchCondition(query.search);
    if (condition === null) {
      clauses.push('0');
    } else {
      clauses.push(condition.sql);
      bindings.push(...condition.bindings);
    }
  }

  return {
    sql: clauses.length === 0 ? '' : `\nWHERE ${clauses.join('\n  AND ')}`,
    bindings,
  };
}

export function createFacetPlan(
  query: CatalogQuery,
  category: CategoryDefinition,
  key: string,
  brands: readonly string[],
): FacetPlan | null {
  const where = createFilterWhere(query, category, { excludeKey: key });
  if (key === 'brand') {
    const allowedBrands = [...new Set(brands)].filter((brand) => brand.length > 0).sort();
    const brandCondition =
      allowedBrands.length === 0 ? '0' : `p.brand IN (${placeholders(allowedBrands.length)})`;
    return {
      name: 'facet:brand',
      key,
      sql: `SELECT p.brand AS value, COUNT(DISTINCT p.slug) AS total
FROM products AS p INDEXED BY products_lookup_idx${where.sql}${where.sql ? `\n  AND ${brandCondition}` : `\nWHERE ${brandCondition}`}
GROUP BY p.brand
ORDER BY p.brand ASC`,
      bindings: [...where.bindings, ...allowedBrands],
    };
  }

  const definition = category.parameters.find((parameter) => parameter.key === key);
  if (definition === undefined) return null;
  const values =
    definition.type === 'boolean'
      ? ['true', 'false']
      : definition.type === 'enum' || definition.type === 'multiselect'
        ? [...definition.options]
        : [];
  if (values.length === 0) return null;
  const clauses = [
    where.sql.replace(/^\nWHERE /u, ''),
    'facet_option.key = ?',
    `facet_option.value IN (${placeholders(values.length)})`,
  ].filter((clause) => clause.length > 0);
  return {
    name: `facet:${key}`,
    key,
    sql: `SELECT facet_option.value AS value, COUNT(DISTINCT p.slug) AS total
FROM parameter_options AS facet_option
JOIN products AS p INDEXED BY products_lookup_idx ON p.slug = facet_option.product_slug
WHERE ${clauses.join('\n  AND ')}
GROUP BY facet_option.value
ORDER BY facet_option.value ASC`,
    bindings: [...where.bindings, key, ...values],
  };
}
