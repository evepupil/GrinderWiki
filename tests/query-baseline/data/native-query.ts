import Database from 'better-sqlite3';
import { performance } from 'node:perf_hooks';
import type { QueryCase, QueryResult, SqlValue } from '../contracts.js';

export function executeNativeQuery(databasePath: string, queryCase: QueryCase): QueryResult {
  const database = new Database(databasePath, { readonly: true, fileMustExist: true });
  try {
    database.pragma('query_only = ON');
    const statement = database.prepare(queryCase.sql).raw(true);
    const columns = statement.columns().map(({ name }) => name);
    const startedAt = performance.now();
    const rawRows = statement.all(...queryCase.bindings) as unknown[][];
    const durationMs = performance.now() - startedAt;
    const rows = rawRows.map((row): readonly SqlValue[] =>
      row.map((value): SqlValue => {
        if (value === null || typeof value === 'string' || typeof value === 'number') {
          return value;
        }
        throw new TypeError(`Query returned a non-SQL-primitive value: ${typeof value}`);
      }),
    );

    return { columns, rows, durationMs };
  } finally {
    database.close();
  }
}
