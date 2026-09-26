import { describe, expect, it } from 'vitest';
import type { QueryCase } from '../contracts.js';

describe('published native query cases', () => {
  it('cover full-text alias lookup, filters, stable weight pagination, counts, and brand facets', async () => {
    const { QUERY_CASES } = await import('./query-cases.js');
    const queryCases: readonly QueryCase[] = QUERY_CASES;
    const caseText = (queryCase: QueryCase): string =>
      `${queryCase.name}\n${queryCase.sql}`.toLowerCase();

    expect(queryCases.length).toBeGreaterThanOrEqual(6);
    for (const queryCase of queryCases) {
      expect(queryCase.name.length).toBeGreaterThan(0);
      expect(queryCase.sql.length).toBeGreaterThan(0);
      expect(typeof queryCase.selective).toBe('boolean');
      expect((queryCase.sql.match(/\?/g) ?? []).length).toBe(queryCase.bindings.length);
    }

    expect(
      queryCases.some((queryCase) => {
        const text = caseText(queryCase);
        return text.includes('match') && (text.includes('alias') || text.includes('products_fts'));
      }),
    ).toBe(true);
    expect(
      queryCases.some((queryCase) => {
        const sql = queryCase.sql.toLowerCase();
        return (
          /\bbrand\b/.test(sql) &&
          sql.includes('weight_g') &&
          sql.includes('in_production') &&
          (sql.includes('between') || sql.includes('>=') || sql.includes('<='))
        );
      }),
    ).toBe(true);

    const weightPages = queryCases.filter((queryCase) => {
      const sql = queryCase.sql.toLowerCase();
      return (
        /order\s+by\s+[^;]*weight_g/.test(sql) && /\blimit\b/.test(sql) && /\boffset\b/.test(sql)
      );
    });
    expect(weightPages.length).toBeGreaterThanOrEqual(2);
    expect(queryCases.some((queryCase) => /\bcount\s*\(/i.test(queryCase.sql))).toBe(true);
    expect(
      queryCases.some((queryCase) => {
        const sql = queryCase.sql.toLowerCase();
        return /\bcount\s*\(/.test(sql) && /\bgroup\s+by\s+[^;]*brand/.test(sql);
      }),
    ).toBe(true);
  });
});
