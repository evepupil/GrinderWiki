import { z } from 'zod';

import type {
  CategoryDefinition,
  NumericRange,
  ParameterDefinition,
  ProductFact,
  ProductInput,
} from '../types.js';
import { isValidHttpUrl, sourceEvidenceSchema } from './primitives.js';

const nonNegativeNumber = z.number().nonnegative();
const nonBlankTrimmedString = z.string().trim().min(1);

const numericRangeSchema = z
  .object({
    min: nonNegativeNumber,
    max: nonNegativeNumber,
  })
  .strict()
  .refine((range) => range.min <= range.max, { message: 'Range minimum must not exceed maximum' });

const productFactSchema = z
  .object({
    value: z.union([
      nonNegativeNumber,
      z.string(),
      z.boolean(),
      z.array(z.string()),
      numericRangeSchema,
    ]),
    unit: z.enum(['mm', 'g', 'W', 'rpm', 'g/s', 'count', 'year']).nullable(),
    sources: z.array(sourceEvidenceSchema).min(1),
  })
  .strict();

const unresolvedFactSchema = z
  .object({
    key: z.string().regex(/^[a-z][a-z0-9_]*$/),
    candidates: z.array(productFactSchema).min(2),
  })
  .strict();

const referencedSlugSchema = z.string().regex(/^[a-z0-9][a-z0-9-]{0,95}$/);

const brandInfoSchema = z
  .object({
    website: z.string().refine(isValidHttpUrl, { message: 'Must be a valid http or https URL' }),
    country: nonBlankTrimmedString.nullable(),
    source: sourceEvidenceSchema,
  })
  .strict();

const productRelationsSchema = z
  .object({
    series: nonBlankTrimmedString.nullable(),
    family: nonBlankTrimmedString.nullable(),
    previousSlug: referencedSlugSchema.nullable(),
    variantSlugs: z.array(referencedSlugSchema),
    source: sourceEvidenceSchema,
  })
  .strict()
  .superRefine((relations, context) => {
    const seen = new Set<string>();
    relations.variantSlugs.forEach((slug, index) => {
      if (seen.has(slug)) {
        context.addIssue({
          code: 'custom',
          path: ['variantSlugs', index],
          message: 'Variant slugs must not be repeated',
        });
      }
      seen.add(slug);
      if (slug === relations.previousSlug) {
        context.addIssue({
          code: 'custom',
          path: ['variantSlugs', index],
          message: 'Previous product must not also be a variant',
        });
      }
    });
  });

function isNumericRange(value: ProductFact['value']): value is NumericRange {
  return typeof value === 'object' && !Array.isArray(value) && 'min' in value && 'max' in value;
}

export function factDefinitionIssues(fact: ProductFact, definition: ParameterDefinition): string[] {
  const issues: string[] = [];
  if (fact.unit !== definition.unit) {
    issues.push(`Unit must be ${definition.unit ?? 'null'}`);
  }

  const value = fact.value;
  switch (definition.type) {
    case 'number':
      if (typeof value === 'number') {
        if (!Number.isFinite(value) || value < 0)
          issues.push('Value must be finite and non-negative');
      } else if (isNumericRange(value)) {
        if (
          !Number.isFinite(value.min) ||
          !Number.isFinite(value.max) ||
          value.min < 0 ||
          value.max < 0 ||
          value.min > value.max
        ) {
          issues.push('Range must be finite, non-negative, and ordered');
        }
      } else {
        issues.push('Value must be a number or numeric range');
      }
      break;
    case 'text':
      if (typeof value !== 'string' || value.trim().length === 0) {
        issues.push('Value must be non-empty text');
      } else if (definition.key === 'manual_url' && !isValidHttpUrl(value)) {
        issues.push('Value must be a valid http or https URL');
      }
      break;
    case 'boolean':
      if (typeof value !== 'boolean') issues.push('Value must be boolean');
      break;
    case 'enum':
      if (typeof value !== 'string' || !definition.options.includes(value)) {
        issues.push('Value must be one of the defined options');
      }
      break;
    case 'multiselect':
      if (
        !Array.isArray(value) ||
        value.length === 0 ||
        value.some(
          (option: unknown) => typeof option !== 'string' || !definition.options.includes(option),
        )
      ) {
        issues.push('Value must contain one or more defined options');
      } else if (new Set(value).size !== value.length) {
        issues.push('Options must not be repeated');
      }
      break;
  }

  return issues;
}

function addDefinitionIssues(
  fact: ProductFact,
  definition: ParameterDefinition,
  path: (string | number)[],
  context: z.RefinementCtx,
): void {
  for (const message of factDefinitionIssues(fact, definition)) {
    context.addIssue({ code: 'custom', path, message });
  }
}

function productSchemaFor(category: CategoryDefinition) {
  const definitions = new Map(
    category.parameters.map((definition) => [definition.key, definition]),
  );

  return z
    .object({
      slug: z.string().regex(/^[a-z0-9-]{1,96}$/),
      brand: z
        .string()
        .refine((value) => value.trim().length > 0, { message: 'Must not be empty' }),
      model: z
        .string()
        .refine((value) => value.trim().length > 0, { message: 'Must not be empty' }),
      aliases: z.array(
        z.string().refine((value) => value.trim().length > 0, { message: 'Must not be empty' }),
      ),
      officialUrl: z
        .string()
        .refine(isValidHttpUrl, { message: 'Must be a valid http or https URL' }),
      marketEvidence: sourceEvidenceSchema,
      availability: z.enum(['available', 'discontinued', 'unknown']),
      availabilitySource: sourceEvidenceSchema.nullable(),
      facts: z.record(z.string(), productFactSchema),
      unresolvedFacts: z.array(unresolvedFactSchema).default([]),
      brandInfo: brandInfoSchema.nullable().optional(),
      relations: productRelationsSchema.nullable().optional(),
      images: z.array(
        z
          .object({
            path: z
              .string()
              .refine((value) => value.trim().length > 0, { message: 'Must not be empty' }),
            alt: z
              .string()
              .refine((value) => value.trim().length > 0, { message: 'Must not be empty' }),
            source: sourceEvidenceSchema,
          })
          .strict(),
      ),
    })
    .strict()
    .superRefine((product, context) => {
      const addIssue = (path: (string | number)[], message: string): void => {
        context.addIssue({ code: 'custom', path, message });
      };

      if (product.availability !== 'unknown' && product.availabilitySource === null) {
        addIssue(['availabilitySource'], 'A source is required for known availability');
      }

      if (product.relations !== undefined && product.relations !== null) {
        if (product.relations.previousSlug === product.slug) {
          addIssue(['relations', 'previousSlug'], 'A product cannot reference itself as previous');
        }
        product.relations.variantSlugs.forEach((slug, index) => {
          if (slug === product.slug) {
            addIssue(['relations', 'variantSlugs', index], 'A product cannot reference itself');
          }
        });
      }

      for (const [key, fact] of Object.entries(product.facts)) {
        const definition = definitions.get(key);
        if (definition === undefined) {
          addIssue(['facts', key], 'Unknown parameter key');
          continue;
        }
        addDefinitionIssues(fact, definition, ['facts', key], context);
      }

      const unresolvedKeys = new Set<string>();
      for (const [index, unresolved] of product.unresolvedFacts.entries()) {
        const path = ['unresolvedFacts', index] as (string | number)[];
        if (unresolvedKeys.has(unresolved.key)) {
          addIssue([...path, 'key'], 'Duplicate unresolved parameter key');
        }
        unresolvedKeys.add(unresolved.key);
        if (Object.hasOwn(product.facts, unresolved.key)) {
          addIssue([...path, 'key'], 'A parameter cannot be both confirmed and unresolved');
        }

        const definition = definitions.get(unresolved.key);
        if (definition === undefined) {
          addIssue([...path, 'key'], 'Unknown parameter key');
          continue;
        }
        unresolved.candidates.forEach((candidate, candidateIndex) => {
          addDefinitionIssues(
            candidate,
            definition,
            [...path, 'candidates', candidateIndex],
            context,
          );
        });
      }
    });
}

export function parseProduct(input: unknown, category: CategoryDefinition): ProductInput {
  const parsed = productSchemaFor(category).parse(input);
  const { brandInfo, relations, ...product } = parsed;
  return {
    ...product,
    ...(brandInfo === undefined ? {} : { brandInfo }),
    ...(relations === undefined ? {} : { relations }),
  };
}
