import { z } from 'zod';

import type { CategoryDefinition } from '../types.js';
import { normalizeQuery } from '../query/normalize.js';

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
    preferredDirection: z.enum(['lower', 'higher']).optional(),
  })
  .strict();

const scenarioRangeSchema = z
  .object({
    min: z.number().nonnegative().optional(),
    max: z.number().nonnegative().optional(),
  })
  .strict()
  .refine((range) => range.min !== undefined || range.max !== undefined, {
    message: 'Scenario ranges must include a boundary',
  })
  .refine((range) => range.min === undefined || range.max === undefined || range.min <= range.max, {
    message: 'Range minimum must not exceed maximum',
  });

const scenarioQuerySchema = z
  .object({
    brands: z.array(z.string().min(1)).max(64).optional(),
    includeDiscontinued: z.boolean().optional(),
    sortKey: z.string().optional(),
    direction: z.enum(['asc', 'desc']).optional(),
    page: z.number().int().positive().max(1_000_000).optional(),
    pageSize: z.union([z.literal(6), z.literal(12), z.literal(24), z.literal(48)]).optional(),
    search: z.string().max(120).optional(),
    ranges: z.record(z.string(), scenarioRangeSchema).optional(),
    selections: z.record(z.string(), z.array(z.string().min(1)).max(32)).optional(),
    flags: z.record(z.string(), z.boolean()).optional(),
  })
  .strict();

const scenarioSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/),
    label: z.string().min(1),
    query: scenarioQuerySchema,
  })
  .strict();

const categorySchema = z
  .object({
    id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/),
    schemaVersion: z.literal(1),
    name: z.string().min(1),
    productName: z
      .string()
      .refine((value) => value.trim().length > 0, { message: 'Must not be empty' })
      .optional(),
    productNamePlural: z
      .string()
      .refine((value) => value.trim().length > 0, { message: 'Must not be empty' })
      .optional(),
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
    scenarios: z.array(scenarioSchema).optional(),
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
      if (parameter.preferredDirection !== undefined && parameter.type !== 'number') {
        context.addIssue({
          code: 'custom',
          path: ['parameters', index, 'preferredDirection'],
          message: 'Preferred direction is only valid for numeric parameters',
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

    const scenarioIds = new Set<string>();
    for (const [scenarioIndex, scenario] of (category.scenarios ?? []).entries()) {
      if (scenarioIds.has(scenario.id)) {
        context.addIssue({
          code: 'custom',
          path: ['scenarios', scenarioIndex, 'id'],
          message: 'Duplicate scenario id',
        });
      }
      scenarioIds.add(scenario.id);

      for (const [key, range] of Object.entries(scenario.query.ranges ?? {})) {
        const definition = definitions.get(key);
        if (definition?.type !== 'number') {
          context.addIssue({
            code: 'custom',
            path: ['scenarios', scenarioIndex, 'query', 'ranges', key],
            message: 'Scenario ranges require a numeric parameter',
          });
        } else if (
          definition.unit === 'year' &&
          ((range.min !== undefined && !Number.isInteger(range.min)) ||
            (range.max !== undefined && !Number.isInteger(range.max)))
        ) {
          context.addIssue({
            code: 'custom',
            path: ['scenarios', scenarioIndex, 'query', 'ranges', key],
            message: 'Year ranges must use integer boundaries',
          });
        }
      }

      for (const [key, options] of Object.entries(scenario.query.selections ?? {})) {
        const definition = definitions.get(key);
        if (definition?.type !== 'enum' && definition?.type !== 'multiselect') {
          context.addIssue({
            code: 'custom',
            path: ['scenarios', scenarioIndex, 'query', 'selections', key],
            message: 'Scenario selections require an option parameter',
          });
          continue;
        }
        options.forEach((option, optionIndex) => {
          if (!definition.options.includes(option)) {
            context.addIssue({
              code: 'custom',
              path: ['scenarios', scenarioIndex, 'query', 'selections', key, optionIndex],
              message: 'Unknown scenario option',
            });
          }
        });
      }

      for (const key of Object.keys(scenario.query.flags ?? {})) {
        if (definitions.get(key)?.type !== 'boolean') {
          context.addIssue({
            code: 'custom',
            path: ['scenarios', scenarioIndex, 'query', 'flags', key],
            message: 'Scenario flags require a boolean parameter',
          });
        }
      }
    }
  });

export function parseCategory(input: unknown): CategoryDefinition {
  const { parameters, scenarios, productName, productNamePlural, ...base } =
    categorySchema.parse(input);
  const category: CategoryDefinition = {
    ...base,
    ...(productName === undefined ? {} : { productName }),
    ...(productNamePlural === undefined ? {} : { productNamePlural }),
    parameters: parameters.map(({ preferredDirection, ...definition }) => ({
      ...definition,
      ...(preferredDirection === undefined ? {} : { preferredDirection }),
    })),
  };
  return scenarios === undefined
    ? category
    : {
        ...category,
        scenarios: scenarios.map((scenario) => ({
          id: scenario.id,
          label: scenario.label,
          query: normalizeQuery(scenario.query, category),
        })),
      };
}
