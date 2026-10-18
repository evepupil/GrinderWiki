import { z } from "zod";
import { InputError, issuesFromZod } from "../issues.js";
import type { CategoryDefinition } from "../types.js";

// 一个站的品类数据结构文件 sites/<站点>/category.json：参数、单位、分组、上网站的最低要求和场景组合。

const unitSchema = z.enum(["mm", "g", "W", "rpm", "g/s", "V", "Hz", "USD", "JPY", "count", "year", "month"]).nullable();

const parameterSchema = z
  .object({
    key: z.string().regex(/^[a-z][a-z0-9_]*$/),
    label: z.string().min(1),
    description: z.string().min(1),
    group: z.string().min(1),
    type: z.enum(["number", "text", "boolean", "enum", "multiselect"]),
    unit: unitSchema,
    options: z.array(z.string().min(1)),
    sortable: z.boolean(),
    preferredDirection: z.enum(["lower", "higher"]).optional(),
    format: z.enum(["url", "country"]).optional(),
  })
  .strict();

const scenarioRangeSchema = z
  .object({
    min: z.number().nonnegative().optional(),
    max: z.number().nonnegative().optional(),
  })
  .strict()
  .refine((range) => range.min !== undefined || range.max !== undefined, { message: "范围至少写一端" })
  .refine((range) => range.min === undefined || range.max === undefined || range.min <= range.max, {
    message: "范围的 min 不能大于 max",
  });

const scenarioSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/),
    label: z.string().min(1),
    query: z
      .object({
        ranges: z.record(z.string(), scenarioRangeSchema).optional(),
        selections: z.record(z.string(), z.array(z.string().min(1)).max(32)).optional(),
        flags: z.record(z.string(), z.boolean()).optional(),
      })
      .strict(),
  })
  .strict();

const categorySchema = z
  .object({
    id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/),
    schemaVersion: z.literal(1),
    name: z.string().min(1),
    productName: z.string().min(1).optional(),
    productNamePlural: z.string().min(1).optional(),
    groups: z.array(z.object({ key: z.string().regex(/^[a-z0-9][a-z0-9-]*$/), label: z.string().min(1) }).strict()),
    parameters: z.array(parameterSchema),
    listFields: z.array(z.string()),
    requiredFields: z.array(z.string()),
    minimumFacts: z.number().int().nonnegative(),
    scenarios: z.array(scenarioSchema).optional(),
    brandSegments: z
      .array(z.string().regex(/^[a-z0-9][a-z0-9-]*$/))
      .min(1)
      .optional(),
    /** 不按市场筛商品的站写 false：每款不交「能买到」的证明，找品牌时不写美国市场（功能 1.6）。 */
    requireMarketEvidence: z.boolean().optional(),
    /** 参数值能用哪些来源类别（功能 1.5）；不写是 official、retailer、press，要用测评站的加上 review。 */
    sourceKinds: z
      .array(z.enum(["official", "retailer", "press", "review"]))
      .min(1)
      .optional(),
  })
  .strict()
  .superRefine((category, context) => {
    const issue = (path: PropertyKey[], message: string): void => {
      context.addIssue({ code: "custom", path, message });
    };

    const groupKeys = new Set<string>();
    category.groups.forEach((group, index) => {
      if (groupKeys.has(group.key)) issue(["groups", index, "key"], "分组重复");
      groupKeys.add(group.key);
    });

    const definitions = new Map<string, (typeof category.parameters)[number]>();
    category.parameters.forEach((parameter, index) => {
      const path = ["parameters", index];
      if (definitions.has(parameter.key)) issue([...path, "key"], "参数重复");
      definitions.set(parameter.key, parameter);
      if (!groupKeys.has(parameter.group)) issue([...path, "group"], "没有这个分组");
      if (parameter.sortable && parameter.type !== "number") issue([...path, "sortable"], "只有数值参数能排序");
      if (parameter.preferredDirection !== undefined && parameter.type !== "number") {
        issue([...path, "preferredDirection"], "只有数值参数能定更优方向");
      }
      if (parameter.format !== undefined && parameter.type !== "text")
        issue([...path, "format"], "只有文字参数才有格式要求");
      if (parameter.type === "number" && parameter.unit === null) issue([...path, "unit"], "数值参数要有单位");
      if (parameter.type !== "number" && parameter.unit !== null) issue([...path, "unit"], "只有数值参数才有单位");
      const choice = parameter.type === "enum" || parameter.type === "multiselect";
      if (choice && parameter.options.length === 0) issue([...path, "options"], "选项类参数要列出选项");
      if (!choice && parameter.options.length > 0) issue([...path, "options"], "只有选项类参数才有选项");
      if (new Set(parameter.options).size !== parameter.options.length) issue([...path, "options"], "选项重复");
    });

    if (
      category.brandSegments !== undefined &&
      new Set(category.brandSegments).size !== category.brandSegments.length
    ) {
      issue(["brandSegments"], "产品线重复");
    }

    if (category.sourceKinds !== undefined) {
      if (new Set(category.sourceKinds).size !== category.sourceKinds.length) issue(["sourceKinds"], "来源类别重复");
      if (!category.sourceKinds.includes("official")) issue(["sourceKinds"], "官方来源（official）一定要收");
    }

    for (const field of ["listFields", "requiredFields"] as const) {
      category[field].forEach((key, index) => {
        if (!definitions.has(key)) issue([field, index], "没有这个参数");
      });
    }

    (category.scenarios ?? []).forEach((scenario, index) => {
      const path = ["scenarios", index, "query"];
      for (const key of Object.keys(scenario.query.ranges ?? {})) {
        if (definitions.get(key)?.type !== "number") issue([...path, "ranges", key], "范围条件只能用在数值参数上");
      }
      for (const [key, options] of Object.entries(scenario.query.selections ?? {})) {
        const definition = definitions.get(key);
        if (definition?.type !== "enum" && definition?.type !== "multiselect") {
          issue([...path, "selections", key], "选项条件只能用在选项类参数上");
        } else if (options.some((option) => !definition.options.includes(option))) {
          issue([...path, "selections", key], "有不认识的选项");
        }
      }
      for (const key of Object.keys(scenario.query.flags ?? {})) {
        if (definitions.get(key)?.type !== "boolean") issue([...path, "flags", key], "开关条件只能用在是否类参数上");
      }
    });
  });

export function parseCategory(input: unknown): CategoryDefinition {
  const parsed = categorySchema.safeParse(input);
  if (!parsed.success) throw new InputError(issuesFromZod(parsed.error));
  const {
    parameters,
    scenarios,
    productName,
    productNamePlural,
    brandSegments,
    requireMarketEvidence,
    sourceKinds,
    ...base
  } = parsed.data;
  return {
    ...base,
    ...(productName === undefined ? {} : { productName }),
    ...(productNamePlural === undefined ? {} : { productNamePlural }),
    ...(brandSegments === undefined ? {} : { brandSegments }),
    ...(requireMarketEvidence === undefined ? {} : { requireMarketEvidence }),
    ...(sourceKinds === undefined ? {} : { sourceKinds }),
    parameters: parameters.map(({ preferredDirection, format, ...definition }) => ({
      ...definition,
      ...(preferredDirection === undefined ? {} : { preferredDirection }),
      ...(format === undefined ? {} : { format }),
    })),
    ...(scenarios === undefined
      ? {}
      : {
          scenarios: scenarios.map((scenario) => ({
            id: scenario.id,
            label: scenario.label,
            query: {
              ...(scenario.query.ranges === undefined ? {} : { ranges: scenario.query.ranges }),
              ...(scenario.query.selections === undefined ? {} : { selections: scenario.query.selections }),
              ...(scenario.query.flags === undefined ? {} : { flags: scenario.query.flags }),
            },
          })),
        }),
  };
}
