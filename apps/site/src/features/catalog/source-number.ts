import { sourcesForProduct } from '@wiki-forge/catalog';
import type { ProductFact, PublicProduct } from '@wiki-forge/catalog';

export function sourceNumberForFact(
  product: PublicProduct,
  fact: ProductFact | undefined,
): number | undefined {
  const firstSource = fact?.sources[0];
  if (firstSource === undefined) return undefined;

  const index = sourcesForProduct(product).findIndex(
    (source) => source.url === firstSource.url && source.retrievedAt === firstSource.retrievedAt,
  );
  return index < 0 ? undefined : index + 1;
}
