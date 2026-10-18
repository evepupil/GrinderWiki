import { z } from "zod";
import { COUNTRY_CODE_MESSAGE, isCountryCode } from "../countries.js";
import { InputError, issuesFromZod, type InputIssue } from "../issues.js";
import { convertValue } from "../units.js";
import type {
  CategoryDefinition,
  NumericRange,
  ParameterDefinition,
  ParameterValue,
  ProductFact,
  ProductInput,
  SourceKind,
  UnresolvedFact,
} from "../types.js";
import {
  factSourceSchema,
  httpUrlSchema,
  isValidHttpUrl,
  nonBlankString,
  slugSchema,
  sourceEvidenceSchema,
} from "./primitives.js";

// 一款产品的资料文件（kind: "product"）：先查结构，再按品类定义逐个参数查类型、选项和单位，
// 数值参数把原文单位换算成规范单位。出错时一次列出全部问题。

/** 一款最多收几张官方产品图。 */
export const MAX_IMAGES = 6;

/** 品类定义没写 sourceKinds 时参数值能用的来源类别；测评站要站点自己开（功能 1.5）。 */
export const DEFAULT_SOURCE_KINDS: readonly SourceKind[] = ["official", "retailer", "press"];

/** 这个品类的参数值能用哪些来源类别。 */
export function factSourceKinds(category: CategoryDefinition): ReadonlySet<SourceKind> {
  return new Set(category.sourceKinds ?? DEFAULT_SOURCE_KINDS);
}

const rangeSchema = z.object({ min: z.number(), max: z.number() }).strict();

export const rawFactSchema = z
  .object({
    value: z.union([z.number(), z.string(), z.boolean(), z.array(z.string()), rangeSchema]),
    unit: z.string().nullable(),
    sources: z.array(factSourceSchema).min(1, { message: "至少要有一条来源" }),
  })
  .strict();

export type RawFact = z.infer<typeof rawFactSchema>;

const relationsSchema = z
  .object({
    series: nonBlankString.nullable(),
    family: nonBlankString.nullable(),
    previousSlug: slugSchema.nullable(),
    variantSlugs: z.array(slugSchema),
    source: sourceEvidenceSchema,
  })
  .strict();

const rawProductSchema = z
  .object({
    kind: z.literal("product"),
    slug: slugSchema,
    brand: nonBlankString,
    model: nonBlankString,
    aliases: z.array(nonBlankString),
    officialUrl: httpUrlSchema,
    // 品类定义不要求市场证明的站可以写 null 或不写（功能 1.6）；要求的站在下面查。
    marketEvidence: sourceEvidenceSchema.nullable().optional(),
    availability: z.enum(["available", "discontinued", "unknown"]),
    availabilitySource: sourceEvidenceSchema.nullable(),
    facts: z.record(z.string(), rawFactSchema),
    unresolvedFacts: z.array(
      z
        .object({
          key: z.string(),
          candidates: z.array(rawFactSchema).min(2, { message: "说法不一至少要两个候选值" }),
        })
        .strict(),
    ),
    images: z
      .array(z.object({ path: nonBlankString, alt: nonBlankString, source: sourceEvidenceSchema }).strict())
      .max(MAX_IMAGES, { message: `最多 ${String(MAX_IMAGES)} 张图，只留这个型号的官方产品图` }),
    relations: relationsSchema.nullable(),
  })
  .strict();

function isRange(value: ParameterValue): value is NumericRange {
  return typeof value === "object" && !Array.isArray(value);
}

function isFiniteNonNegative(value: number): boolean {
  return Number.isFinite(value) && value >= 0;
}

/**
 * 查一个参数值是否符合定义，数值参数顺带换算单位；有问题记进 issues 并返回 null。
 * sourceKinds 是这个品类的参数值能用的来源类别，用了别的类别（例如没开测评的站用了 review）也记进 issues。
 */
export function normalizeFact(
  raw: RawFact,
  definition: ParameterDefinition,
  path: string,
  issues: InputIssue[],
  sourceKinds: ReadonlySet<SourceKind>,
): ProductFact | null {
  const fail = (field: string, message: string): null => {
    issues.push({ path: `${path}.${field}`, message });
    return null;
  };
  raw.sources.forEach((source, index) => {
    if (!sourceKinds.has(source.kind)) {
      issues.push({
        path: `${path}.sources.${String(index)}.kind`,
        message: `这个站的参数不收 ${source.kind} 来源，只能用 ${[...sourceKinds].join("、")}`,
      });
    }
  });
  const { value } = raw;

  if (definition.type === "number") {
    if (definition.unit === null) return fail("unit", "品类定义里这个参数缺少单位");
    const numeric = typeof value === "number" || (isRange(value) && !Array.isArray(value));
    if (!numeric) return fail("value", '要填数字，或 { "min": 数字, "max": 数字 } 表示范围');
    const range = typeof value === "number" ? null : value;
    if (typeof value === "number" && !isFiniteNonNegative(value)) return fail("value", "数字不能是负数");
    if (range !== null) {
      if (!isFiniteNonNegative(range.min) || !isFiniteNonNegative(range.max)) {
        return fail("value", "范围两端不能是负数");
      }
      if (range.min > range.max) return fail("value", "范围的 min 不能大于 max");
    }
    if (raw.unit === null) return fail("unit", `要写单位，这个参数的规范单位是 ${definition.unit}`);
    const converted = convertValue(
      typeof value === "number" ? value : { min: value.min, max: value.max },
      raw.unit,
      definition.unit,
    );
    if (!converted.ok) return fail("unit", converted.message);
    if (definition.unit === "year" || definition.unit === "count") {
      const whole =
        typeof converted.value === "number" ? [converted.value] : [converted.value.min, converted.value.max];
      if (!whole.every(Number.isInteger)) return fail("value", "年份和个数必须是整数");
    }
    return { value: converted.value, unit: definition.unit, sources: raw.sources };
  }

  if (raw.unit !== null) return fail("unit", "只有数值参数才写单位，这里填 null");

  switch (definition.type) {
    case "text":
      if (typeof value !== "string" || value.trim().length === 0) return fail("value", "要填一段文字");
      if (definition.format === "url" && !isValidHttpUrl(value)) return fail("value", "必须是 http 或 https 网址");
      if (definition.format === "country" && !isCountryCode(value)) return fail("value", COUNTRY_CODE_MESSAGE);
      break;
    case "boolean":
      if (typeof value !== "boolean") return fail("value", "要填 true 或 false");
      break;
    case "enum":
      if (typeof value !== "string" || !definition.options.includes(value)) {
        return fail("value", `只能是 ${definition.options.join("、")} 之一`);
      }
      break;
    case "multiselect":
      if (!Array.isArray(value) || value.length === 0) return fail("value", "要填一个或多个选项组成的数组");
      if (value.some((option) => !definition.options.includes(option))) {
        return fail("value", `选项只能从 ${definition.options.join("、")} 里选`);
      }
      if (new Set(value).size !== value.length) return fail("value", "选项不能重复");
      break;
  }
  return { value, unit: null, sources: raw.sources };
}

/** 检查并整理一款产品的资料；不合格时抛出带全部问题的 InputError。 */
export function parseProduct(input: unknown, category: CategoryDefinition): ProductInput {
  const parsed = rawProductSchema.safeParse(input);
  if (!parsed.success) throw new InputError(issuesFromZod(parsed.error));
  const raw = parsed.data;
  const issues: InputIssue[] = [];
  const definitions = new Map(category.parameters.map((definition) => [definition.key, definition]));
  const sourceKinds = factSourceKinds(category);

  if (raw.availability !== "unknown" && raw.availabilitySource === null) {
    issues.push({ path: "availabilitySource", message: "在售或停产要写来源；拿不准就把 availability 填 unknown" });
  }
  const marketEvidence = raw.marketEvidence ?? null;
  if (marketEvidence === null && category.requireMarketEvidence !== false) {
    issues.push({ path: "marketEvidence", message: "这个站要写证明这款买得到的来源（见资料格式的 marketEvidence）" });
  }

  const facts: Record<string, ProductFact> = {};
  for (const [key, fact] of Object.entries(raw.facts)) {
    const definition = definitions.get(key);
    if (definition === undefined) {
      issues.push({ path: `facts.${key}`, message: "品类定义里没有这个参数" });
      continue;
    }
    const normalized = normalizeFact(fact, definition, `facts.${key}`, issues, sourceKinds);
    if (normalized !== null) facts[key] = normalized;
  }

  const unresolvedFacts: UnresolvedFact[] = [];
  const unresolvedKeys = new Set<string>();
  raw.unresolvedFacts.forEach((unresolved, index) => {
    const path = `unresolvedFacts.${String(index)}`;
    if (unresolvedKeys.has(unresolved.key)) issues.push({ path: `${path}.key`, message: "同一个参数重复出现" });
    unresolvedKeys.add(unresolved.key);
    if (Object.hasOwn(raw.facts, unresolved.key)) {
      issues.push({ path: `${path}.key`, message: "说法不一的参数不能同时写进 facts" });
    }
    const definition = definitions.get(unresolved.key);
    if (definition === undefined) {
      issues.push({ path: `${path}.key`, message: "品类定义里没有这个参数" });
      return;
    }
    const candidates = unresolved.candidates.flatMap((candidate, candidateIndex) => {
      const normalized = normalizeFact(
        candidate,
        definition,
        `${path}.candidates.${String(candidateIndex)}`,
        issues,
        sourceKinds,
      );
      return normalized === null ? [] : [normalized];
    });
    unresolvedFacts.push({ key: unresolved.key, candidates });
  });

  if (raw.relations !== null) {
    if (raw.relations.previousSlug === raw.slug) {
      issues.push({ path: "relations.previousSlug", message: "上一代不能是它自己" });
    }
    raw.relations.variantSlugs.forEach((slug, index) => {
      if (slug === raw.slug)
        issues.push({ path: `relations.variantSlugs.${String(index)}`, message: "其他版本不能是它自己" });
    });
    if (new Set(raw.relations.variantSlugs).size !== raw.relations.variantSlugs.length) {
      issues.push({ path: "relations.variantSlugs", message: "版本不能重复" });
    }
  }

  if (issues.length > 0) throw new InputError(issues);

  return {
    slug: raw.slug,
    brand: raw.brand.trim(),
    model: raw.model.trim(),
    aliases: raw.aliases.map((alias) => alias.trim()),
    officialUrl: raw.officialUrl,
    marketEvidence,
    availability: raw.availability,
    availabilitySource: raw.availabilitySource,
    facts,
    unresolvedFacts,
    images: raw.images,
    relations: raw.relations,
  };
}

/** 已入库（已是规范单位）的参数值还符不符合品类定义，来源类别还在不在这个品类允许的范围里；上网站前的检查用。 */
export function storedFactIssues(
  fact: ProductFact,
  definition: ParameterDefinition,
  sourceKinds: ReadonlySet<SourceKind>,
): string[] {
  if (fact.unit !== definition.unit) return [`单位应是 ${definition.unit ?? "空"}`];
  const issues: InputIssue[] = [];
  normalizeFact(
    { value: fact.value as RawFact["value"], unit: fact.unit, sources: [...fact.sources] },
    definition,
    "",
    issues,
    sourceKinds,
  );
  return issues.map((issue) => issue.message);
}
