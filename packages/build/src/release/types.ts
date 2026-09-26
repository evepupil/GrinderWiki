import type { SiteConfig } from '@wiki-forge/catalog';

export interface ReleaseBlocker {
  readonly code: string;
  readonly message: string;
}

export interface ReleaseAsset {
  readonly path: string;
  readonly sizeBytes: number;
  readonly sha256: string;
}

export interface ReleaseCoverage {
  readonly path: string | null;
  readonly sha256: string | null;
  readonly status: 'complete' | 'missing' | 'invalid';
  readonly checkedAt: string | null;
  readonly scope: string | null;
  readonly evidenceUrls: readonly string[];
}

export interface ReleaseDatabaseSample {
  readonly offset: number;
  readonly hex: string;
}

export interface ReleaseDatabase {
  readonly localPath: string;
  readonly sizeBytes: number;
  readonly sha256: string;
  readonly objectPath: string | null;
  readonly url: string | null;
  readonly samples: readonly ReleaseDatabaseSample[];
}

export interface ReleaseWorkerEntry {
  readonly path: string;
  readonly sizeBytes: number;
  readonly sha256: string;
}

export interface ReleaseSitemap {
  readonly paths: readonly string[];
  readonly submissionUrls: readonly string[];
}

export interface ReleasePlan {
  readonly version: 1;
  readonly generatedAt: string;
  readonly site: SiteConfig;
  readonly preparedDirectory: string;
  readonly sourceDirectory: string;
  readonly releaseDirectory: string;
  readonly assetsDirectory: string;
  readonly manifestPath: string;
  readonly manifestSha256: string;
  readonly siteConfigSha256: string;
  readonly coverage: ReleaseCoverage;
  readonly files: readonly ReleaseAsset[];
  readonly database: ReleaseDatabase;
  readonly workerEntry: ReleaseWorkerEntry | null;
  readonly workerConfigPath: string;
  readonly workerConfigSha256: string;
  readonly sitemap: ReleaseSitemap;
  readonly blockers: readonly ReleaseBlocker[];
}

export interface SitemapSubmissionResult {
  readonly status: 'submitted' | 'not-submitted';
  readonly channels: readonly string[];
  readonly reason?: string;
}

export interface ReleaseAdapters {
  uploadDatabase(context: { readonly plan: ReleasePlan }): Promise<void>;
  verifyDatabase(context: { readonly plan: ReleasePlan }): Promise<void>;
  publishSite(context: { readonly plan: ReleasePlan }): Promise<void>;
  verifySite(context: { readonly plan: ReleasePlan }): Promise<void>;
  submitSitemap(context: { readonly plan: ReleasePlan }): Promise<SitemapSubmissionResult>;
}

export interface ReleaseExecutionResult {
  readonly status: 'complete';
  readonly completedStages: readonly [
    'uploadDatabase',
    'verifyDatabase',
    'publishSite',
    'verifySite',
    'submitSitemap',
  ];
  readonly sitemap: SitemapSubmissionResult;
}

export interface CreateReleasePlanOptions {
  readonly site: SiteConfig;
  readonly preparedDirectory: string;
  readonly outputDirectory: string;
  readonly releaseDirectory: string;
  readonly coveragePath?: string;
  readonly workerEntryPath?: string;
}
