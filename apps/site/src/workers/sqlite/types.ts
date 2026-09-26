export type SqlValue = string | number | null;

export interface QueryStatement {
  readonly name: string;
  readonly sql: string;
  readonly bindings: readonly SqlValue[];
}

export interface QueryResult {
  readonly columns: readonly string[];
  readonly rows: readonly (readonly SqlValue[])[];
  readonly durationMs: number;
}

export interface BrowserQueryDriver {
  open(databaseUrl: string): Promise<void>;
  query(statement: QueryStatement): Promise<QueryResult>;
  close(): Promise<void>;
}
