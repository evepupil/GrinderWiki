import type { CatalogQuery, CategoryDefinition, ParameterDefinition } from '../types.js';

const DEFAULT_QUERY: CatalogQuery = {
  brands: [],
  includeDiscontinued: false,
  sortKey: 'release_year',
  direction: 'desc',
  page: 1,
  pageSize: 12,
};

const PARAMETER_KEY = /^[a-z][a-z0-9_]*$/;
const SEARCH_TOKEN = /[\p{L}\p{N}]+/gu;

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

export function normalizeSearchText(input: unknown): string | undefined {
  if (typeof input !== 'string') return undefined;
  const text = Array.from(input.trim().replace(/\s+/gu, ' ')).slice(0, 120).join('');
  return text.length === 0 ? undefined : text;
}

function isNumericValue(value: unknown, definition: ParameterDefinition): value is number {
  return (
    typeof value === 'number' &&
    Number.isFinite(value) &&
    value >= 0 &&
    (definition.unit !== 'year' || Number.isInteger(value))
  );
}

function normalizedRanges(
  input: unknown,
  category: CategoryDefinition,
): Record<string, { min?: number; max?: number }> {
  const ranges: Record<string, { min?: number; max?: number }> = {};
  const definitions = new Map(category.parameters.map((parameter) => [parameter.key, parameter]));
  for (const [key, rawRange] of Object.entries(asRecord(input)).sort(([left], [right]) =>
    left.localeCompare(right),
  )) {
    const definition = definitions.get(key);
    if (definition?.type !== 'number') continue;
    const range = asRecord(rawRange);
    const hasMin = Object.hasOwn(range, 'min');
    const hasMax = Object.hasOwn(range, 'max');
    if (
      (!hasMin && !hasMax) ||
      Object.keys(range).some((field) => field !== 'min' && field !== 'max')
    ) {
      continue;
    }
    if (
      (hasMin && !isNumericValue(range['min'], definition)) ||
      (hasMax && !isNumericValue(range['max'], definition))
    ) {
      continue;
    }
    const min = hasMin ? (range['min'] as number) : undefined;
    const max = hasMax ? (range['max'] as number) : undefined;
    if (min !== undefined && max !== undefined && min > max) continue;
    ranges[key] = {
      ...(min === undefined ? {} : { min }),
      ...(max === undefined ? {} : { max }),
    };
  }
  return ranges;
}

function normalizedSelections(
  input: unknown,
  category: CategoryDefinition,
): Record<string, string[]> {
  const selections: Record<string, string[]> = {};
  const definitions = new Map(category.parameters.map((parameter) => [parameter.key, parameter]));
  for (const [key, rawValues] of Object.entries(asRecord(input)).sort(([left], [right]) =>
    left.localeCompare(right),
  )) {
    const definition = definitions.get(key);
    if (
      definition === undefined ||
      (definition.type !== 'enum' && definition.type !== 'multiselect') ||
      !Array.isArray(rawValues)
    ) {
      continue;
    }
    const selected = new Set<string>();
    for (const value of rawValues) {
      if (typeof value === 'string' && definition.options.includes(value)) selected.add(value);
      if (selected.size === 32) break;
    }
    const values = definition.options.filter((option) => selected.has(option));
    if (values.length > 0) selections[key] = values;
  }
  return selections;
}

function normalizedFlags(input: unknown, category: CategoryDefinition): Record<string, boolean> {
  const flags: Record<string, boolean> = {};
  const definitions = new Map(category.parameters.map((parameter) => [parameter.key, parameter]));
  for (const [key, value] of Object.entries(asRecord(input)).sort(([left], [right]) =>
    left.localeCompare(right),
  )) {
    if (definitions.get(key)?.type === 'boolean' && typeof value === 'boolean') {
      flags[key] = value;
    }
  }
  return flags;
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
  const ranges = normalizedRanges(record['ranges'], category);
  const selections = normalizedSelections(record['selections'], category);
  const flags = normalizedFlags(record['flags'], category);
  const search = normalizeSearchText(record['search']);

  return {
    brands: normalizedBrands(record['brands']),
    includeDiscontinued: record['includeDiscontinued'] === true,
    sortKey: validSort ? requestedSort : 'release_year',
    direction:
      validSort && (rawDirection === 'asc' || rawDirection === 'desc') ? rawDirection : 'desc',
    page: requestedPage <= 1_000_000 ? requestedPage : 1,
    pageSize,
    ...(search === undefined ? {} : { search }),
    ...(Object.keys(ranges).length === 0 ? {} : { ranges }),
    ...(Object.keys(selections).length === 0 ? {} : { selections }),
    ...(Object.keys(flags).length === 0 ? {} : { flags }),
  };
}

function searchInteger(value: string | null): number | undefined {
  if (value === null || !/^\d+$/.test(value)) return undefined;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : undefined;
}

function searchNumber(value: string): number {
  if (!/^-?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(value)) return Number.NaN;
  return Number(value);
}

export function queryFromSearch(search: string, category: CategoryDefinition): CatalogQuery {
  const parameters = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const ranges: Record<string, Record<string, number>> = Object.create(null) as Record<
    string,
    Record<string, number>
  >;
  const selections: Record<string, string[]> = Object.create(null) as Record<string, string[]>;
  const flags: Record<string, boolean> = Object.create(null) as Record<string, boolean>;

  for (const [key, value] of parameters) {
    if (key.startsWith('min.') || key.startsWith('max.')) {
      const boundary = key.slice(0, key.indexOf('.'));
      const parameterKey = key.slice(boundary.length + 1);
      if (parameterKey.length > 0) {
        const range = (ranges[parameterKey] ??= {});
        range[boundary === 'min' ? 'min' : 'max'] = searchNumber(value);
      }
    } else if (key.startsWith('option.')) {
      const parameterKey = key.slice('option.'.length);
      if (parameterKey.length > 0) (selections[parameterKey] ??= []).push(value);
    } else if (key.startsWith('flag.')) {
      const parameterKey = key.slice('flag.'.length);
      if (parameterKey.length > 0 && (value === '1' || value === '0')) {
        flags[parameterKey] = value === '1';
      }
    }
  }

  return normalizeQuery(
    {
      brands: parameters.getAll('brand'),
      includeDiscontinued: parameters.getAll('archived').includes('1'),
      sortKey: parameters.get('sort') ?? 'release_year',
      direction: parameters.get('dir') ?? 'desc',
      page: searchInteger(parameters.get('page')),
      pageSize: searchInteger(parameters.get('size')),
      search: parameters.get('q'),
      ranges,
      selections,
      flags,
    },
    category,
  );
}

function queryToSearchNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

export function queryToSearch(query: CatalogQuery): string {
  const parameters = new URLSearchParams();
  for (const brand of normalizedBrands(query.brands)) parameters.append('brand', brand);
  if (query.includeDiscontinued) parameters.set('archived', '1');
  if (typeof query.sortKey === 'string' && query.sortKey !== 'release_year') {
    parameters.set('sort', query.sortKey);
  }
  if (query.direction === 'asc') parameters.set('dir', 'asc');
  if (query.page !== 1 && Number.isSafeInteger(query.page) && query.page > 0) {
    parameters.set('page', String(query.page));
  }
  if (query.pageSize !== 12 && [6, 12, 24, 48].includes(query.pageSize)) {
    parameters.set('size', String(query.pageSize));
  }

  const search = normalizeSearchText(query.search);
  if (search !== undefined) parameters.set('q', search);

  const ranges = asRecord(query.ranges);
  for (const key of Object.keys(ranges).sort()) {
    if (!PARAMETER_KEY.test(key)) continue;
    const range = asRecord(ranges[key]);
    const min = range['min'];
    const max = range['max'];
    if (
      Object.keys(range).some((field) => field !== 'min' && field !== 'max') ||
      (min !== undefined && !queryToSearchNumber(min)) ||
      (max !== undefined && !queryToSearchNumber(max)) ||
      (min === undefined && max === undefined) ||
      (typeof min === 'number' && typeof max === 'number' && min > max)
    ) {
      continue;
    }
    if (min !== undefined) parameters.set(`min.${key}`, String(min));
    if (max !== undefined) parameters.set(`max.${key}`, String(max));
  }

  const selections = asRecord(query.selections);
  for (const key of Object.keys(selections).sort()) {
    if (!PARAMETER_KEY.test(key) || !Array.isArray(selections[key])) continue;
    const values = [
      ...new Set((selections[key] as unknown[]).filter((value) => typeof value === 'string')),
    ]
      .sort()
      .slice(0, 32);
    for (const value of values) parameters.append(`option.${key}`, value);
  }

  const flags = asRecord(query.flags);
  for (const key of Object.keys(flags).sort()) {
    if (PARAMETER_KEY.test(key) && typeof flags[key] === 'boolean') {
      parameters.set(`flag.${key}`, flags[key] ? '1' : '0');
    }
  }
  return parameters.toString();
}

export function normalizeSearchName(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');
}

export function searchTokens(text: string): string[] {
  return [...text.matchAll(SEARCH_TOKEN)].slice(0, 8).map(([token]) => token);
}
