import { z } from 'zod';

import type { CategoryDefinition } from '../types.js';

const unitSchema = z.enum(['mm', 'g', 'W', 'rpm', 'g/s', 'count', 'year']).nullable();

const parameterSchema = z
  .object({
    key: z.string().regex(/^[a-z][a-z0-9_]*$/),
    label: z.string().min(1),
    description: z.string().min(1),
    group: z.string().min(1),
    type: z.enum(['number', 'text', 'boolean', 'enum', 'multiselect']),
    unit: unitSchema,
    options: z.array(z.string().min(1)),
    sortable: z.boolean(),
  })
  .strict();

const categorySchema = z
  .object({
    id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/),
    schemaVersion: z.literal(1),
    name: z.string().min(1),
    groups: z.array(
      z
        .object({
          key: z.string().regex(/^[a-z0-9][a-z0-9-]*$/),
          label: z.string().min(1),
        })
        .strict(),
    ),
    parameters: z.array(parameterSchema),
    listFields: z.array(z.string()),
    requiredFields: z.array(z.string()),
    minimumFacts: z.number().int().nonnegative(),
  })
  .strict()
  .superRefine((category, context) => {
    const groupKeys = new Set<string>();
    for (const [index, group] of category.groups.entries()) {
      if (groupKeys.has(group.key)) {
        context.addIssue({
          code: 'custom',
          path: ['groups', index, 'key'],
          message: 'Duplicate group key',
        });
      }
      groupKeys.add(group.key);
    }

    const definitions = new Map<string, (typeof category.parameters)[number]>();
    for (const [index, parameter] of category.parameters.entries()) {
      if (definitions.has(parameter.key)) {
        context.addIssue({
          code: 'custom',
          path: ['parameters', index, 'key'],
          message: 'Duplicate parameter key',
        });
      }
      definitions.set(parameter.key, parameter);

      if (!groupKeys.has(parameter.group)) {
        context.addIssue({
          code: 'custom',
          path: ['parameters', index, 'group'],
          message: 'Unknown group key',
        });
      }
      if (parameter.sortable && parameter.type !== 'number') {
        context.addIssue({
          code: 'custom',
          path: ['parameters', index, 'sortable'],
          message: 'Only numeric parameters can be sorted',
        });
      }
      if (parameter.type === 'number' && parameter.unit === null) {
        context.addIssue({
          code: 'custom',
          path: ['parameters', index, 'unit'],
          message: 'Numeric parameters require a unit',
        });
      }
      if (
        (parameter.type === 'enum' || parameter.type === 'multiselect') &&
        parameter.options.length === 0
      ) {
        context.addIssue({
          code: 'custom',
          path: ['parameters', index, 'options'],
          message: 'Choice parameters require options',
        });
      }
      if (
        parameter.type !== 'enum' &&
        parameter.type !== 'multiselect' &&
        parameter.options.length > 0
      ) {
        context.addIssue({
          code: 'custom',
          path: ['parameters', index, 'options'],
          message: 'Only choice parameters can have options',
        });
      }
      if (parameter.type !== 'number' && parameter.unit !== null) {
        context.addIssue({
          code: 'custom',
          path: ['parameters', index, 'unit'],
          message: 'Only numeric parameters can have a unit',
        });
      }
      if (new Set(parameter.options).size !== parameter.options.length) {
        context.addIssue({
          code: 'custom',
          path: ['parameters', index, 'options'],
          message: 'Options must be unique',
        });
      }
    }

    for (const field of ['listFields', 'requiredFields'] as const) {
      const seen = new Set<string>();
      category[field].forEach((key, index) => {
        if (seen.has(key)) {
          context.addIssue({
            code: 'custom',
            path: [field, index],
            message: 'Duplicate parameter key',
          });
        }
        seen.add(key);
        if (!definitions.has(key)) {
          context.addIssue({
            code: 'custom',
            path: [field, index],
            message: 'Unknown parameter key',
          });
        }
      });
    }
  });

export function parseCategory(input: unknown): CategoryDefinition {
  return categorySchema.parse(input);
}
