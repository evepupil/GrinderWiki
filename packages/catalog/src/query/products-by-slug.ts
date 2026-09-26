import type { SqlPlan } from '../types.js';

const PRODUCT_SLUG = /^[a-z0-9-]{1,96}$/;

export function createProductsBySlugPlan(slugs: readonly string[]): SqlPlan {
  const selected = [...new Set(slugs.filter((slug) => PRODUCT_SLUG.test(slug)))].slice(0, 4);
  if (selected.length === 0) {
    return {
      name: 'products-by-slug',
      sql: 'SELECT p.document AS document FROM products AS p WHERE 0',
      bindings: [],
    };
  }
  return {
    name: 'products-by-slug',
    sql: `SELECT p.document AS document
FROM products AS p
WHERE p.slug IN (${selected.map(() => '?').join(', ')})
ORDER BY p.slug ASC`,
    bindings: selected,
  };
}
