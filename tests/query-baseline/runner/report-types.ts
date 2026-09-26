import type { FixtureInfo, QueryResult, TransferSample } from '../contracts.js';
import type { MemoryReport } from './process-memory.js';

export type ReportJson =
  string | number | boolean | null | readonly ReportJson[] | { readonly [key: string]: ReportJson };

export interface FailureRecord {
  readonly stage: string;
  readonly message: string;
  readonly details?: Readonly<Record<string, ReportJson>>;
}

export interface FixtureReport extends FixtureInfo {
  readonly sizeMiB: number;
}

export interface TransferMetrics {
  readonly requests: number;
  readonly bytesSent: number;
  readonly partialContentResponses: number;
  readonly statusCounts: Readonly<Record<string, number>>;
  readonly transfers: readonly TransferSample[];
}

export interface QueryMeasurement extends TransferMetrics {
  readonly elapsedMs: number;
  readonly result: QueryResult;
  readonly openMs?: number;
  readonly queryMs?: number;
}

export interface BrowserQueryCaseReport {
  readonly name: string;
  readonly selective: boolean;
  cold: QueryMeasurement | null;
  warm: QueryMeasurement | null;
  closeMs?: number;
}

export interface ContinuousQuerySample extends TransferMetrics {
  readonly index: number;
  readonly elapsedMs: number;
  readonly result: QueryResult;
}

export interface ContinuousQueriesReport {
  readonly count: number;
  readonly databaseSizeBytes: number;
  readonly results: readonly ContinuousQuerySample[];
  readonly closeMs: number;
}

export type PendingCallOutcome =
  | { readonly ok: true; readonly result: QueryResult }
  | { readonly ok: false; readonly error: string };

export interface CloseFaultInjectionReport {
  readonly hangingRequests: number;
  readonly pendingOutcome?: PendingCallOutcome;
  readonly closeMs?: number;
  readonly closeTimeoutMs: number;
  readonly reopenedResult?: QueryResult;
  readonly reopenSucceeded?: boolean;
  readonly error?: string;
}

export interface BrowserRunReport {
  readonly engine: string;
  readonly viewport: string;
  readonly dimensionMode: string;
  readonly realDevice: boolean;
  browserVersion?: string;
  assetServerPort?: string;
  databaseServerPort?: string;
  queryCases: BrowserQueryCaseReport[];
  continuousQueries: ContinuousQueriesReport | null;
  closeFaultInjection: CloseFaultInjectionReport | null;
  memory: MemoryReport | null;
}

export interface MemoryMeasurement extends MemoryReport {
  readonly engine: string;
  readonly viewport: string;
}

export interface BaselineReport {
  readonly startedAt: string;
  completedAt: string | null;
  readonly tools: Readonly<Record<string, string | null>>;
  fixture: FixtureReport | null;
  readonly browserRuns: BrowserRunReport[];
  readonly memoryMeasurements: MemoryMeasurement[];
  readonly failures: FailureRecord[];
  readonly gaps: string[];
}
