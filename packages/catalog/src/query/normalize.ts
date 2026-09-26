import type { CatalogQuery, CategoryDefinition } from '../types.js';

const DEFAULT_QUERY: CatalogQuery = {
  brands: [],
  includeDiscontinued: false,
  sortKey: 'release_year',
  direction: 'desc',
  page: 1,
  pageSize: 12,
};

function asRecord(input: unknown): Record<string, unknown> {
  return typeof input === 'object' && input !== null && !Array.isArray(input)
    ? (input as Record<string, unknown>)
    : {};
}

function normalizedBrands(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  const brands: string[] = [];
  const seen = new Set<string>();
  for (const value of input) {
    if (typeof value !== 'string') continue;
    const brand = value.trim();
    if (brand.length === 0 || seen.has(brand)) continue;
    seen.add(brand);
    brands.push(brand);
    if (brands.length === 64) break;
  }
  return brands;
}

function isSortableKey(key: string, category: CategoryDefinition): boolean {
  const definition = category.parameters.find((parameter) => parameter.key === key);
  if (definition === undefined) return key === 'release_year';
  return definition.type === 'number' && definition.sortable;
}

function positiveInteger(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : fallback;
}

export function defaultQuery(): CatalogQuery {
  return { ...DEFAULT_QUERY, brands: [] };
}

export function normalizeQuery(input: unknown, category: CategoryDefinition): CatalogQuery {
  const record = asRecord(input);
  const rawSort = record['sortKey'];
  const requestedSort = typeof rawSort === 'string' ? rawSort : 'release_year';
  const validSort = isSortableKey(requestedSort, category);
  const rawPageSize = record['pageSize'];
  const allowedPageSizes = [6, 12, 24, 48] as const;
  const pageSize =
    typeof rawPageSize === 'number' && Number.isFinite(rawPageSize)
      ? (allowedPageSizes.filter((size) => size <= rawPageSize).at(-1) ?? 6)
      : 12;
  const requestedPage = positiveInteger(record['page'], 1);
  const rawDirection = record['direction'];

  return {
    brands: normalizedBrands(record['brands']),
    includeDiscontinued: record['includeDiscontinued'] === true,
    sortKey: validSort ? requestedSort : 'release_year',
    direction:
      validSort && (rawDirection === 'asc' || rawDirection === 'desc') ? rawDirection : 'desc',
    page: requestedPage <= 1_000_000 ? requestedPage : 1,
    pageSize,
  };
}

function searchInteger(value: string | null): number | undefined {
  if (value === null || !/^\d+$/.test(value)) return undefined;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : undefined;
}

export function queryFromSearch(search: string, category: CategoryDefinition): CatalogQuery {
  const parameters = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const page = searchInteger(parameters.get('page'));
  const pageSize = searchInteger(parameters.get('size'));
  return normalizeQuery(
    {
      brands: parameters.getAll('brand'),
      includeDiscontinued: parameters.getAll('archived').includes('1'),
      sortKey: parameters.get('sort') ?? 'release_year',
      direction: parameters.get('dir') ?? 'desc',
      page,
      pageSize,
    },
    category,
  );
}

export function queryToSearch(query: CatalogQuery): string {
  const parameters = new URLSearchParams();
  for (const brand of normalizedBrands(query.brands)) parameters.append('brand', brand);
  if (query.includeDiscontinued) parameters.set('archived', '1');
  if (query.sortKey !== 'release_year') parameters.set('sort', query.sortKey);
  if (query.direction !== 'desc') parameters.set('dir', query.direction);
  if (query.page !== 1) parameters.set('page', String(query.page));
  if (query.pageSize !== 12) parameters.set('size', String(query.pageSize));
  return parameters.toString();
}
