export type SqlValue = string | number | null;

export interface QueryCase {
  readonly name: string;
  readonly sql: string;
  readonly bindings: readonly SqlValue[];
  readonly selective: boolean;
}

export interface FixtureInfo {
  readonly path: string;
  readonly rowCount: number;
  readonly sizeBytes: number;
  readonly schemaVersion: number;
}

export interface FixtureOptions {
  readonly rowCount?: number;
}

export interface TestFileServerOptions {
  readonly databasePath: string;
  readonly assetsDirectory?: string;
}

export interface QueryResult {
  readonly columns: readonly string[];
  readonly rows: readonly (readonly SqlValue[])[];
  readonly durationMs: number;
}

export interface BrowserQueryDriver {
  open(databaseUrl: string): Promise<void>;
  query(queryCase: QueryCase): Promise<QueryResult>;
  close(): Promise<void>;
}

export interface TransferSample {
  readonly method: string;
  readonly path: string;
  readonly range: string | null;
  readonly status: number;
  readonly bytesSent: number;
  readonly contentRange: string | null;
}

export interface TestFileServer {
  readonly baseUrl: string;
  readonly databaseUrl: string;
  getTransfers(): readonly TransferSample[];
  clearTransfers(): void;
  close(): Promise<void>;
}

declare global {
  interface Window {
    queryBaseline: BrowserQueryDriver;
  }
}
