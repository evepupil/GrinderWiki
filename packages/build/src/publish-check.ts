import { publicationIssues } from '@wiki-forge/catalog';
import type { CategoryDefinition, StoredProduct } from '@wiki-forge/catalog';

export interface PublishCheckResult {
  readonly products: readonly StoredProduct[];
  readonly rejected: readonly { readonly slug: string; readonly reasons: readonly string[] }[];
}

export function checkPublishableProducts(
  products: readonly StoredProduct[],
  category: CategoryDefinition,
): PublishCheckResult {
  const accepted: StoredProduct[] = [];
  const rejected: { slug: string; reasons: readonly string[] }[] = [];
  const seenSlugs = new Set<string>();

  for (const product of products) {
    let reasons: string[];
    try {
      reasons = publicationIssues(product, category);
    } catch (error) {
      reasons = [`publication check failed: ${errorMessage(error)}`];
    }

    if (!/^[a-z0-9][a-z0-9-]{0,95}$/.test(product.slug)) {
      reasons.push('slug is not a safe public identifier');
    }
    if (reasons.length > 0) {
      rejected.push({ slug: product.slug, reasons });
      continue;
    }
    if (seenSlugs.has(product.slug)) {
      throw new Error(`Duplicate publishable product slug: ${product.slug}`);
    }
    seenSlugs.add(product.slug);
    accepted.push(product);
  }

  return { products: accepted, rejected };
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
