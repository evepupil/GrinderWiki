import type { PublicProduct, SearchSuggestion, SqlPlan } from '../types.js';
import { normalizeSearchName, normalizeSearchText } from './normalize.js';
import { searchCondition } from './filters.js';

function normalizedLimit(limit: number): number {
  if (!Number.isFinite(limit)) return 8;
  return Math.max(1, Math.min(100, Math.floor(limit)));
}

export function createSuggestionPlan(text: string, limit = 8, near = false): SqlPlan {
  const normalizedText = normalizeSearchText(text);
  const normalizedName = normalizedText === undefined ? '' : normalizeSearchName(normalizedText);
  const prefix = Array.from(normalizedName).slice(0, 2).join('');
  const useNear = near && prefix.length >= 2;
  const conditions: string[] = [];
  const bindings: (string | number | null)[] = [];

  if (useNear) {
    conditions.push(`EXISTS (
      SELECT 1
      FROM product_names AS near_name
      WHERE near_name.product_slug = p.slug
        AND near_name.normalized >= ?
        AND near_name.normalized < ?
    )`);
    bindings.push(prefix, `${prefix}\uffff`);
  } else if (normalizedText !== undefined) {
    const condition = searchCondition(normalizedText);
    if (condition === null) conditions.push('0');
    else {
      conditions.push(condition.sql);
      bindings.push(...condition.bindings);
    }
  }

  const rowLimit = useNear ? 100 : normalizedLimit(limit);
  return {
    name: useNear ? 'suggestions:near' : 'suggestions',
    sql: `SELECT p.document AS document
FROM products AS p${conditions.length === 0 ? '' : `\nWHERE ${conditions.join('\n  AND ')}`}
ORDER BY CASE WHEN p.availability = ? THEN 0 ELSE 1 END,
  p.brand ASC,
  p.model ASC,
  p.slug ASC
LIMIT ?`,
    bindings: [...bindings, 'available', rowLimit],
  };
}

function productNames(product: PublicProduct): string[] {
  const names = [
    `${product.brand} ${product.model}`,
    product.model,
    ...product.aliases,
    product.brand,
  ];
  return [...new Set(names.map(normalizeSearchName).filter((name) => name.length > 0))];
}

function boundedDistance(leftText: string, rightText: string, maximum: number): number {
  const left = Array.from(leftText);
  const right = Array.from(rightText);
  if (Math.abs(left.length - right.length) > maximum) return maximum + 1;

  let previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let row = 1; row <= left.length; row += 1) {
    const current = Array.from({ length: right.length + 1 }, () => maximum + 1);
    if (row <= maximum) current[0] = row;
    const firstColumn = Math.max(1, row - maximum);
    const lastColumn = Math.min(right.length, row + maximum);
    let rowMinimum = current[0] ?? maximum + 1;
    for (let column = firstColumn; column <= lastColumn; column += 1) {
      const substitutionCost = left[row - 1] === right[column - 1] ? 0 : 1;
      const deletion = (previous[column] ?? maximum + 1) + 1;
      const insertion = (current[column - 1] ?? maximum + 1) + 1;
      const substitution = (previous[column - 1] ?? maximum + 1) + substitutionCost;
      current[column] = Math.min(deletion, insertion, substitution);
      rowMinimum = Math.min(rowMinimum, current[column] ?? maximum + 1);
    }
    if (rowMinimum > maximum) return maximum + 1;
    previous = current;
  }
  const distance = previous[right.length];
  return distance !== undefined && distance <= maximum ? distance : maximum + 1;
}

function suggestion(product: PublicProduct, match: SearchSuggestion['match']): SearchSuggestion {
  return {
    slug: product.slug,
    brand: product.brand,
    model: product.model,
    imageUrl: product.images[0]?.thumbnailUrl ?? null,
    match,
  };
}

export function rankSearchSuggestions(
  text: string,
  products: readonly PublicProduct[],
  limit = 8,
): SearchSuggestion[] {
  const requested = normalizedLimit(limit);
  const normalizedText = normalizeSearchText(text);
  if (normalizedText === undefined) return [];
  const query = normalizeSearchName(normalizedText);
  if (query.length === 0) return [];

  const candidates = products.slice(0, 100);
  const direct: { product: PublicProduct; match: 'exact' | 'prefix'; index: number }[] = [];
  const near: { product: PublicProduct; distance: number; index: number }[] = [];
  const seen = new Set<string>();
  const maximumDistance = Math.max(2, Math.floor(Array.from(query).length / 4));

  candidates.forEach((product, index) => {
    if (seen.has(product.slug)) return;
    seen.add(product.slug);
    const names = productNames(product);
    const exact = names.some((name) => name === query);
    const prefix = !exact && names.some((name) => name.startsWith(query));
    if (exact || prefix) {
      direct.push({ product, match: exact ? 'exact' : 'prefix', index });
      return;
    }

    let distance = maximumDistance + 1;
    for (const name of names) {
      if (Math.abs(Array.from(name).length - Array.from(query).length) > maximumDistance) continue;
      distance = Math.min(distance, boundedDistance(query, name, maximumDistance));
      if (distance === 0) break;
    }
    if (distance <= maximumDistance) near.push({ product, distance, index });
  });

  direct.sort((left, right) => {
    const matchOrder = (left.match === 'exact' ? 0 : 1) - (right.match === 'exact' ? 0 : 1);
    return matchOrder || left.index - right.index;
  });
  near.sort((left, right) => left.distance - right.distance || left.index - right.index);

  return [
    ...direct.map(({ product, match }) => suggestion(product, match)),
    ...near.map(({ product }) => suggestion(product, 'near')),
  ].slice(0, requested);
}
