import type { CategoryDefinition } from '@wiki-forge/catalog';

export function productNouns(
  category: Pick<CategoryDefinition, 'productName' | 'productNamePlural'>,
) {
  const singular = category.productName?.trim();
  const plural = category.productNamePlural?.trim();
  return {
    singular: singular === undefined || singular.length === 0 ? 'product' : singular,
    plural: plural === undefined || plural.length === 0 ? 'products' : plural,
  };
}

export function capitalizeNoun(noun: string): string {
  return noun.length === 0 ? noun : `${noun[0]?.toLocaleUpperCase('en-US') ?? ''}${noun.slice(1)}`;
}
