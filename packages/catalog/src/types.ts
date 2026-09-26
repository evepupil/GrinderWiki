export type Unit = 'mm' | 'g' | 'W' | 'rpm' | 'g/s' | 'count' | 'year' | null;
export type Availability = 'available' | 'discontinued' | 'unknown';
export type ParameterValue = string | number | boolean | readonly string[] | NumericRange;

export interface NumericRange {
  readonly min: number;
  readonly max: number;
}

export interface SourceEvidence {
  readonly url: string;
  readonly title: string;
  readonly retrievedAt: string;
  readonly excerpt: string;
}

export interface ProductFact {
  readonly value: ParameterValue;
  readonly unit: Unit;
  readonly sources: readonly SourceEvidence[];
}

export interface UnresolvedFact {
  readonly key: string;
  readonly candidates: readonly ProductFact[];
}

export interface ParameterDefinition {
  readonly key: string;
  readonly label: string;
  readonly description: string;
  readonly group: string;
  readonly type: 'number' | 'text' | 'boolean' | 'enum' | 'multiselect';
  readonly unit: Unit;
  readonly options: readonly string[];
  readonly sortable: boolean;
}

export interface CategoryDefinition {
  readonly id: string;
  readonly schemaVersion: 1;
  readonly name: string;
  readonly groups: readonly { readonly key: string; readonly label: string }[];
  readonly parameters: readonly ParameterDefinition[];
  readonly listFields: readonly string[];
  readonly requiredFields: readonly string[];
  readonly minimumFacts: number;
}

export interface SiteConfig {
  readonly id: string;
  readonly name: string;
  readonly locale: 'en-US';
  readonly origin: string | null;
  readonly contactEmail: string | null;
  readonly accentColor: string;
  readonly adsEnabled: boolean;
}

export interface ImageInput {
  readonly path: string;
  readonly alt: string;
  readonly source: SourceEvidence;
}

export interface ProductInput {
  readonly slug: string;
  readonly brand: string;
  readonly model: string;
  readonly aliases: readonly string[];
  readonly officialUrl: string;
  readonly marketEvidence: SourceEvidence;
  readonly availability: Availability;
  readonly availabilitySource: SourceEvidence | null;
  readonly facts: Readonly<Record<string, ProductFact>>;
  readonly unresolvedFacts: readonly UnresolvedFact[];
  readonly images: readonly ImageInput[];
}

export interface StoredImage {
  readonly bytes: Uint8Array;
  readonly mimeType: string;
  readonly sha256: string;
  readonly width: number;
  readonly height: number;
  readonly alt: string;
  readonly source: SourceEvidence;
}

export interface StoredProduct extends Omit<ProductInput, 'images'> {
  readonly images: readonly StoredImage[];
}

export interface PublicImage {
  readonly url: string;
  readonly thumbnailUrl: string;
  readonly width: number;
  readonly height: number;
  readonly alt: string;
  readonly source: SourceEvidence;
}

export interface PublicProduct extends Omit<ProductInput, 'images' | 'unresolvedFacts'> {
  readonly images: readonly PublicImage[];
}

export interface CatalogQuery {
  readonly brands: readonly string[];
  readonly includeDiscontinued: boolean;
  readonly sortKey: string;
  readonly direction: 'asc' | 'desc';
  readonly page: number;
  readonly pageSize: number;
}

export interface SqlPlan {
  readonly name: string;
  readonly sql: string;
  readonly bindings: readonly (string | number | null)[];
}

export interface CatalogQueryPlans {
  readonly products: SqlPlan;
  readonly count: SqlPlan;
}

export interface CatalogPage {
  readonly products: readonly PublicProduct[];
  readonly total: number;
  readonly page: number;
  readonly pageSize: number;
}

export interface FormattedFact {
  readonly primary: string;
  readonly secondary: string | null;
}

export interface PreparedSiteManifest {
  readonly schemaVersion: 1;
  readonly site: SiteConfig;
  readonly category: CategoryDefinition;
  readonly databaseUrl: string;
  readonly productCount: number;
  readonly brands: readonly string[];
  readonly generatedAt: string;
  readonly rejected: readonly { readonly slug: string; readonly reasons: readonly string[] }[];
}
