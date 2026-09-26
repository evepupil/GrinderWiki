import type { QueryResult, TransferSample } from '../contracts.js';

export type ReportJson =
  string | number | boolean | null | ReportJson[] | { [key: string]: ReportJson };

export interface FailureRecord {
  stage: string;
  message: string;
  details?: Readonly<Record<string, ReportJson>>;
}

export interface FixtureReport {
  path: string;
  rowCount: number;
  sizeBytes: number;
  sizeMiB: number;
  pageSize: number;
  schemaVersion: number;
}

export interface TransferMetrics {
  requests: number;
  bytesSent: number;
  partialContentResponses: number;
  statusCounts: Readonly<Record<string, number>>;
  transfers: TransferSample[];
}

export interface QueryMeasurement extends TransferMetrics {
  elapsedMs: number;
  openMs?: number;
  queryMs?: number;
  result: QueryResult;
}

export interface ScenarioBrowserReport {
  id: string;
  title: string;
  selective: boolean;
  matchesNative: boolean;
  cold: QueryMeasurement | null;
  warm: QueryMeasurement | null;
  closeMs?: number;
}

export interface ViewportReport {
  name: string;
  mode: string;
  realDevice: false;
  width: number;
  height: number;
  browserVersion: string | null;
  assetServerPort: string | null;
  databaseServerPort: string | null;
  scenarios: ScenarioBrowserReport[];
  error?: string;
}

export interface NativeScenarioReport {
  id: string;
  title: string;
  selective: boolean;
  sql: string;
  bindings: (string | number | null)[];
  result: QueryResult;
  handComputedExpectation: ReportJson;
  expectationMatched: boolean;
}

export interface M2BaselineReport {
  startedAt: string;
  completedAt: string | null;
  tools: Record<string, string | null>;
  fixture: FixtureReport | null;
  cors: {
    checked: boolean;
    allowOrigin: string | null;
    exposedHeaders: string | null;
  };
  nativeScenarios: NativeScenarioReport[];
  viewports: ViewportReport[];
  failures: FailureRecord[];
  gaps: string[];
}
