import type { QueryCase } from '../contracts.js';

export const QUERY_CASES: readonly QueryCase[] = [
  {
    name: 'unique alias full-text lookup',
    sql: `
      SELECT p.id, p.model
      FROM products_fts
      JOIN products AS p ON p.id = products_fts.rowid
      WHERE products_fts MATCH ?
      ORDER BY p.id ASC
    `,
    bindings: ['fixturealias060001'],
    selective: true,
  },
  {
    name: 'brand, inclusive weight range, and in-production filter',
    sql: `
      SELECT id, brand, model, weight_g
      FROM products
      WHERE brand = ? AND weight_g BETWEEN ? AND ? AND in_production = ?
      ORDER BY weight_g ASC, id ASC
      LIMIT ?
    `,
    bindings: ['Fixture Brand 17', 700, 1500, 1, 40],
    selective: true,
  },
  {
    name: 'first page ordered by weight',
    sql: `
      SELECT id, brand, model, weight_g
      FROM products
      ORDER BY weight_g ASC, id ASC
      LIMIT ? OFFSET ?
    `,
    bindings: [25, 0],
    selective: false,
  },
  {
    name: 'second page ordered by weight',
    sql: `
      SELECT id, brand, model, weight_g
      FROM products
      ORDER BY weight_g ASC, id ASC
      LIMIT ? OFFSET ?
    `,
    bindings: [25, 25],
    selective: false,
  },
  {
    name: 'count matching brand, weight range, and production status',
    sql: `
      SELECT COUNT(*) AS count
      FROM products
      WHERE brand = ? AND weight_g BETWEEN ? AND ? AND in_production = ?
    `,
    bindings: ['Fixture Brand 17', 700, 1500, 1],
    selective: false,
  },
  {
    name: 'in-production brand facets',
    sql: `
      SELECT brand, COUNT(*) AS count
      FROM products
      WHERE in_production = ?
      GROUP BY brand
      ORDER BY brand ASC
    `,
    bindings: [1],
    selective: false,
  },
];
