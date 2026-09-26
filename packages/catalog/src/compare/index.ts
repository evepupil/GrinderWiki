import type {
  CategoryDefinition,
  ComparisonResult,
  ComparisonSummary,
  NumericRange,
  ParameterDefinition,
  ParameterValue,
  ProductFact,
  PublicProduct,
} from '../types.js';

const MAX_COMPARISON_PRODUCTS = 4;
const SLUG_PATTERN = /^[a-z0-9-]{1,96}$/;

export function normalizeComparison(input: readonly string[]): string[] {
  const slugs: string[] = [];
  const seen = new Set<string>();

  for (const slug of input) {
    if (typeof slug !== 'string' || !SLUG_PATTERN.test(slug) || seen.has(slug)) continue;
    seen.add(slug);
    slugs.push(slug);
    if (slugs.length === MAX_COMPARISON_PRODUCTS) break;
  }

  return slugs;
}

export function comparisonToSearch(slugs: readonly string[]): string {
  const parameters = new URLSearchParams();
  for (const slug of normalizeComparison(slugs)) parameters.append('product', slug);
  return parameters.toString();
}

export function comparisonFromSearch(search: string): string[] {
  const parameters = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  return normalizeComparison(parameters.getAll('product'));
}

function isNumericRange(value: ParameterValue): value is NumericRange {
  return typeof value === 'object' && !Array.isArray(value) && 'min' in value && 'max' in value;
}

function numericBounds(value: ParameterValue): NumericRange | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return { min: value, max: value };
  if (
    isNumericRange(value) &&
    Number.isFinite(value.min) &&
    Number.isFinite(value.max) &&
    value.min <= value.max
  ) {
    return value;
  }
  return undefined;
}

function equalValues(left: ParameterValue | undefined, right: ParameterValue | undefined): boolean {
  if (left === undefined || right === undefined) return left === right;

  const leftBounds = numericBounds(left);
  const rightBounds = numericBounds(right);
  if (leftBounds !== undefined || rightBounds !== undefined) {
    return leftBounds?.min === rightBounds?.min && leftBounds?.max === rightBounds?.max;
  }

  if (Array.isArray(left) || Array.isArray(right)) {
    if (!Array.isArray(left) || !Array.isArray(right)) return false;
    const leftSet = new Set(left);
    const rightSet = new Set(right);
    return leftSet.size === rightSet.size && [...leftSet].every((value) => rightSet.has(value));
  }

  return typeof left === typeof right && left === right;
}

function preferredProducts(
  definition: ParameterDefinition,
  facts: readonly (ProductFact | undefined)[],
  products: readonly PublicProduct[],
): string[] {
  if (definition.preferredDirection === undefined || products.length < 2) return [];

  const bounds = facts.map((fact) => (fact === undefined ? undefined : numericBounds(fact.value)));
  if (bounds.some((value) => value === undefined)) return [];
  const values = bounds as NumericRange[];

  const firstValue = values[0];
  if (
    firstValue !== undefined &&
    values.every((value) => value.min === firstValue.min && value.max === firstValue.max)
  ) {
    return [];
  }

  return products.flatMap((product, index) => {
    const candidate = values[index];
    if (candidate === undefined) return [];
    const isPreferred = values.every((other, otherIndex) => {
      if (index === otherIndex) return true;
      const candidateIsPoint = candidate.min === candidate.max;
      const otherIsPoint = other.min === other.max;
      if (candidateIsPoint && otherIsPoint && candidate.min === other.min) return true;

      return definition.preferredDirection === 'lower'
        ? candidate.max < other.min
        : candidate.min > other.max;
    });
    return isPreferred ? [product.slug] : [];
  });
}

function orderedDefinitions(category: CategoryDefinition): ParameterDefinition[] {
  const priority = new Map<string, number>();
  for (const key of category.listFields) {
    if (!priority.has(key)) priority.set(key, priority.size);
  }
  if (!priority.has('weight')) priority.set('weight', priority.size);
  for (const definition of category.parameters) {
    if (!priority.has(definition.key)) priority.set(definition.key, priority.size);
  }

  return category.parameters
    .map((definition, index) => ({ definition, index }))
    .sort(
      (left, right) =>
        (priority.get(left.definition.key) ?? Number.MAX_SAFE_INTEGER) -
          (priority.get(right.definition.key) ?? Number.MAX_SAFE_INTEGER) ||
        left.index - right.index,
    )
    .map(({ definition }) => definition);
}

function comparisonSummaries(
  products: readonly PublicProduct[],
  category: CategoryDefinition,
): ComparisonSummary[] {
  if (products.length < 2) return [];

  const summaries: ComparisonSummary[] = [];
  for (const definition of orderedDefinitions(category)) {
    for (let firstIndex = 0; firstIndex < products.length - 1; firstIndex += 1) {
      const first = products[firstIndex];
      if (first === undefined) continue;
      const firstValue = first.facts[definition.key]?.value;
      if (typeof firstValue !== 'number' || !Number.isFinite(firstValue)) continue;

      for (let secondIndex = firstIndex + 1; secondIndex < products.length; secondIndex += 1) {
        const second = products[secondIndex];
        if (second === undefined) continue;
        const secondValue = second.facts[definition.key]?.value;
        if (typeof secondValue !== 'number' || !Number.isFinite(secondValue)) continue;
        if (firstValue === secondValue) continue;

        summaries.push({
          parameterKey: definition.key,
          firstSlug: first.slug,
          secondSlug: second.slug,
          difference: firstValue - secondValue,
        });
        if (summaries.length === 3) return summaries;
      }
    }
  }

  return summaries;
}

export function compareProducts(
  products: readonly PublicProduct[],
  category: CategoryDefinition,
): ComparisonResult {
  const comparedProducts = products.slice(0, MAX_COMPARISON_PRODUCTS);
  const rows = category.parameters.map((definition) => {
    const facts = comparedProducts.map((product) => product.facts[definition.key]);
    return {
      definition,
      facts,
      equal: facts.every((fact) => equalValues(facts[0]?.value, fact?.value)),
      preferredSlugs: preferredProducts(definition, facts, comparedProducts),
    };
  });

  return { rows, summaries: comparisonSummaries(comparedProducts, category) };
}
