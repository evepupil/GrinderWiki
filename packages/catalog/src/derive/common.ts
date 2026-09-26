import type { CategoryDefinition, ParameterDefinition, PublicProduct } from '../types.js';

export type DriveGroup = 'electric' | 'manual';
export type ProductGroup = 'all' | DriveGroup;

export function getDriveGroup(
  product: PublicProduct,
  category: CategoryDefinition,
): ProductGroup | null {
  const definition = category.parameters.find((parameter) => parameter.key === 'grinder_type');
  if (definition === undefined) return 'all';
  if (definition.type !== 'enum') return null;

  const value = product.facts['grinder_type']?.value;
  return value === 'electric' || value === 'manual' ? value : null;
}

export function exactNumber(product: PublicProduct, key: string): number | null {
  const value = product.facts[key]?.value;
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export function compareText(left: string, right: string): number {
  const leftFolded = left.toLowerCase();
  const rightFolded = right.toLowerCase();
  if (leftFolded !== rightFolded) return leftFolded < rightFolded ? -1 : 1;
  if (left !== right) return left < right ? -1 : 1;
  return 0;
}

export function compareProducts(left: PublicProduct, right: PublicProduct): number {
  return (
    compareText(left.brand, right.brand) ||
    compareText(left.model, right.model) ||
    compareText(left.slug, right.slug)
  );
}

export function numericDefinitions(category: CategoryDefinition): readonly ParameterDefinition[] {
  return category.parameters.filter((parameter) => parameter.type === 'number');
}
