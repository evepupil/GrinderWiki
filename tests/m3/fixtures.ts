import type {
  CategoryDefinition,
  ProductFact,
  ProductInput,
  PublicProduct,
  Unit,
} from '../../packages/catalog/src/types.js';
import { makeProduct, source, TEST_CATEGORY } from '../m1/helpers.js';

export const M3_CATEGORY: CategoryDefinition = {
  ...TEST_CATEGORY,
  parameters: TEST_CATEGORY.parameters.map((definition) => {
    if (definition.key === 'drive_type') {
      return {
        ...definition,
        key: 'grinder_type',
        label: 'Grinder type',
        options: ['electric', 'manual'],
      };
    }
    return definition.key === 'weight'
      ? { ...definition, preferredDirection: 'lower' }
      : definition;
  }),
  listFields: TEST_CATEGORY.listFields.map((key) => (key === 'drive_type' ? 'grinder_type' : key)),
  requiredFields: TEST_CATEGORY.requiredFields.map((key) =>
    key === 'drive_type' ? 'grinder_type' : key,
  ),
};

export const SIMILARITY_CATEGORY: CategoryDefinition = {
  ...M3_CATEGORY,
  parameters: [
    ...M3_CATEGORY.parameters,
    {
      key: 'adjustment',
      label: 'Adjustment',
      description: 'Adjustment mechanism.',
      group: 'design',
      type: 'enum',
      unit: null,
      options: ['stepped', 'stepless'],
      sortable: false,
    },
    {
      key: 'finish',
      label: 'Finish',
      description: 'Product finish.',
      group: 'design',
      type: 'text',
      unit: null,
      options: [],
      sortable: false,
    },
  ],
};

export function fact(
  value: ProductFact['value'],
  unit: Unit = null,
  url = 'https://maker.example/spec',
): ProductFact {
  return {
    value,
    unit,
    sources: [source(url)],
  };
}

export function m3Product(options: {
  readonly slug: string;
  readonly brand?: string;
  readonly model?: string;
  readonly driveType?: 'electric' | 'manual';
  readonly weight?: ProductFact['value'];
  readonly extraFacts?: Readonly<Record<string, ProductFact>>;
  readonly omitFacts?: readonly string[];
}): ProductInput {
  const base = makeProduct({
    slug: options.slug,
    brand: options.brand ?? 'Maker Works',
    model: options.model ?? options.slug,
  });
  const omittedFacts = new Set(options.omitFacts ?? []);
  const facts: Record<string, ProductFact> = Object.fromEntries(
    Object.entries({
      ...base.facts,
      ...(options.weight === undefined ? {} : { weight: fact(options.weight, 'g') }),
      ...options.extraFacts,
      grinder_type: fact(options.driveType ?? 'electric'),
    }).filter(([key]) => key !== 'drive_type' && !omittedFacts.has(key)),
  );
  return { ...base, facts };
}

export function toPublicProduct(input: ProductInput): PublicProduct {
  return {
    slug: input.slug,
    brand: input.brand,
    model: input.model,
    aliases: input.aliases,
    officialUrl: input.officialUrl,
    marketEvidence: input.marketEvidence,
    availability: input.availability,
    availabilitySource: input.availabilitySource,
    facts: input.facts,
    images: input.images.map((image) => ({
      url: `/media/${input.slug}-detail.webp`,
      thumbnailUrl: `/media/${input.slug}-thumb.webp`,
      width: 1,
      height: 1,
      alt: image.alt,
      source: image.source,
    })),
    ...(Object.hasOwn(input, 'brandInfo') ? { brandInfo: input.brandInfo } : {}),
    ...(Object.hasOwn(input, 'relations') ? { relations: input.relations } : {}),
  };
}
