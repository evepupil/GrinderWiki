import { normalizeQuery, queryFromSearch, queryToSearch } from '@wiki-forge/catalog';
import type { CatalogQuery, CategoryDefinition } from '@wiki-forge/catalog';

export interface CatalogLocationState {
  readonly query: CatalogQuery;
  readonly columns: readonly string[];
  readonly comparedSlugs: readonly string[];
}

function defaultColumns(category: CategoryDefinition): string[] {
  return category.listFields
    .filter((key, index, fields) => fields.indexOf(key) === index)
    .filter((key) => category.parameters.some((parameter) => parameter.key === key))
    .slice(0, 8);
}

function normalizedColumns(value: string | null, category: CategoryDefinition): string[] {
  if (value === null) return defaultColumns(category);
  const allowed = new Set(category.parameters.map((parameter) => parameter.key));
  return [...new Set(value.split(',').filter((key) => allowed.has(key)))].slice(0, 8);
}

function normalizedCompare(values: readonly string[]): string[] {
  const seen = new Set<string>();
  const slugs: string[] = [];
  for (const value of values) {
    const slug = value.trim();
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || seen.has(slug)) continue;
    seen.add(slug);
    slugs.push(slug);
    if (slugs.length === 4) break;
  }
  return slugs;
}

export function catalogLocationFromSearch(
  search: string,
  category: CategoryDefinition,
): CatalogLocationState {
  const parameters = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  return {
    query: normalizeQuery(queryFromSearch(search, category), category),
    columns: normalizedColumns(parameters.get('columns'), category),
    comparedSlugs: normalizedCompare(parameters.getAll('compare')),
  };
}

export function catalogLocationToSearch(
  query: CatalogQuery,
  category: CategoryDefinition,
  columns: readonly string[],
  comparedSlugs: readonly string[],
): string {
  const normalized = normalizeQuery(query, category);
  const parameters = new URLSearchParams(queryToSearch(normalized));
  parameters.delete('columns');
  parameters.delete('compare');

  const validColumns = normalizedColumns(columns.join(','), category);
  if (validColumns.join(',') !== defaultColumns(category).join(',')) {
    parameters.set('columns', validColumns.join(','));
  }
  for (const slug of normalizedCompare(comparedSlugs)) parameters.append('compare', slug);
  return parameters.toString();
}
