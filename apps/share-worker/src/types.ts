export interface ComparisonFact {
  readonly label: string;
  readonly value: string;
}

export interface ComparisonCard {
  readonly brand: string;
  readonly model: string;
  readonly imageDataUrl: string;
  readonly facts: readonly ComparisonFact[];
}

export interface ProductImageDocument {
  readonly url?: unknown;
  readonly thumbnailUrl?: unknown;
}

export interface ProductFactDocument {
  readonly value: unknown;
  readonly unit?: unknown;
}

export type SelectionResult =
  | { readonly ok: true; readonly slugs: readonly string[] }
  | { readonly ok: false; readonly reason: 'count' | 'slug' };

export interface ProductDocument {
  readonly slug: string;
  readonly brand: string;
  readonly model: string;
  readonly images: readonly ProductImageDocument[];
  readonly facts: Readonly<Record<string, ProductFactDocument>>;
}

export interface WorkerEnv {
  readonly ASSETS: { fetch(request: Request): Promise<Response> };
  readonly SITE_NAME?: string;
  readonly PRODUCT_NAME_PLURAL?: string;
}
