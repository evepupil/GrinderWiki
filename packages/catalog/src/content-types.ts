import type { SourceEvidence } from './types.js';

export interface BrandInfo {
  readonly website: string;
  readonly country: string | null;
  readonly source: SourceEvidence;
}

export interface ProductRelations {
  readonly series: string | null;
  readonly family: string | null;
  readonly previousSlug: string | null;
  readonly variantSlugs: readonly string[];
  readonly source: SourceEvidence;
}

export interface ParameterPosition {
  readonly value: number;
  readonly min: number;
  readonly max: number;
  readonly count: number;
  readonly lowerCount: number;
  readonly equalCount: number;
  readonly percentile: number;
}

export interface ParameterDistribution {
  readonly key: string;
  readonly group: string;
  readonly count: number;
  readonly min: number;
  readonly max: number;
  readonly median: number;
  readonly bins: readonly { readonly min: number; readonly max: number; readonly count: number }[];
}

export interface ProductEnrichment {
  readonly positions: Readonly<Record<string, ParameterPosition>>;
  readonly leaders: readonly string[];
  readonly relatedSlugs: readonly string[];
}

export interface RankingDefinition {
  readonly slug: string;
  readonly key: string;
  readonly group: 'all' | 'electric' | 'manual';
  readonly direction: 'lower' | 'higher';
  readonly entries: readonly {
    readonly slug: string;
    readonly rank: number;
    readonly value: number;
  }[];
}

export interface BrandSummary {
  readonly id: string;
  readonly name: string;
  readonly count: number;
  readonly website: string | null;
  readonly country: string | null;
  readonly source: SourceEvidence | null;
  readonly slugs: readonly string[];
}

export interface DerivedCatalog {
  readonly distributions: readonly ParameterDistribution[];
  readonly rankings: readonly RankingDefinition[];
  readonly brands: readonly BrandSummary[];
  readonly products: Readonly<Record<string, ProductEnrichment>>;
}
