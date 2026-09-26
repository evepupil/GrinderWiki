import type {
  CategoryDefinition,
  ProductInput,
  PublicProduct,
  SourceEvidence,
  StoredProduct,
} from '../types.js';
import { factDefinitionIssues } from '../schema/product.js';
import { isValidHttpUrl, isValidSourceEvidence } from '../schema/primitives.js';

function hasText(value: string): boolean {
  return value.trim().length > 0;
}

function factHasValidSources(fact: ProductInput['facts'][string]): boolean {
  return fact.sources.length > 0 && fact.sources.every(isValidSourceEvidence);
}

export function publicationIssues(
  product: ProductInput | StoredProduct,
  category: CategoryDefinition,
): string[] {
  const issues: string[] = [];
  if (!hasText(product.brand)) issues.push('brand: required');
  if (!hasText(product.model)) issues.push('model: required');
  if (!isValidHttpUrl(product.officialUrl))
    issues.push('officialUrl: a valid http or https URL is required');
  if (!isValidSourceEvidence(product.marketEvidence)) {
    issues.push('marketEvidence: valid US market evidence is required');
  }
  if (product.availability !== 'unknown' && !isValidSourceEvidence(product.availabilitySource)) {
    issues.push('availabilitySource: a valid source is required for known availability');
  }

  const unresolvedKeys = new Set(product.unresolvedFacts.map((fact) => fact.key));
  const definitions = new Map(
    category.parameters.map((definition) => [definition.key, definition]),
  );
  const confirmedKeys = new Set<string>();

  for (const [key, fact] of Object.entries(product.facts)) {
    const definition = definitions.get(key);
    if (definition === undefined) {
      issues.push(`facts.${key}: unknown parameter`);
      continue;
    }
    const factIssues = factDefinitionIssues(fact, definition);
    if (factIssues.length > 0) {
      issues.push(...factIssues.map((message) => `facts.${key}: ${message}`));
    }
    if (!factHasValidSources(fact))
      issues.push(`facts.${key}: at least one valid source is required`);
    if (unresolvedKeys.has(key))
      issues.push(`facts.${key}: cannot be both confirmed and unresolved`);
    if (factIssues.length === 0 && factHasValidSources(fact) && !unresolvedKeys.has(key))
      confirmedKeys.add(key);
  }

  for (const key of category.requiredFields) {
    if (unresolvedKeys.has(key) || !confirmedKeys.has(key)) {
      issues.push(`facts.${key}: required confirmed fact is missing`);
    }
  }

  if (confirmedKeys.size < category.minimumFacts) {
    issues.push(
      `facts: at least ${String(category.minimumFacts)} confirmed sourced facts are required; found ${String(confirmedKeys.size)}`,
    );
  }

  if (product.images.length === 0) issues.push('images: at least one image is required');
  product.images.forEach((image, index) => {
    if (!isValidSourceEvidence(image.source))
      issues.push(`images.${String(index)}.source: valid evidence is required`);
  });

  return issues;
}

export function sourcesForProduct(product: PublicProduct): SourceEvidence[] {
  const sources: SourceEvidence[] = [];
  const seen = new Set<string>();
  const add = (source: SourceEvidence | null): void => {
    if (source === null) return;
    const key = JSON.stringify([source.url, source.retrievedAt]);
    if (seen.has(key)) return;
    seen.add(key);
    sources.push(source);
  };

  add(product.marketEvidence);
  add(product.availabilitySource);
  for (const fact of Object.values(product.facts)) {
    for (const source of fact.sources) add(source);
  }
  for (const image of product.images) add(image.source);
  return sources;
}
