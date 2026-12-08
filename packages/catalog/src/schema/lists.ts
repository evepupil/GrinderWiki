import { z } from "zod";
import { COUNTRY_CODE_MESSAGE, isCountryCode } from "../countries.js";
import { InputError, issuesFromZod, type InputIssue } from "../issues.js";
import type { BrandList, BrandLogoList, CategoryDefinition, ModelList } from "../types.js";
import { httpUrlSchema, nonBlankString, slugSchema, sourceEvidenceSchema } from "./primitives.js";

// 第 1 步交回的品牌清单（kind: "brands"）、第 2 步交回的型号清单（kind: "models"），
// 以及给已有品牌补标志图的清单（kind: "logos"）。

const brandImageSchema = z.object({ path: nonBlankString, source: sourceEvidenceSchema }).strict();

const brandListSchema = z
  .object({
    kind: z.literal("brands"),
    brands: z
      .array(
        z
          .object({
            name: nonBlankString,
            website: httpUrlSchema,
            country: z.string().refine(isCountryCode, { message: COUNTRY_CODE_MESSAGE }).nullable(),
            source: sourceEvidenceSchema,
            catalogUrl: httpUrlSchema.nullable(),
            segments: z.array(nonBlankString).min(1, { message: "至少写一条产品线" }),
            // 品类定义不要求市场证明的站可以不写（功能 1.6）；要求的站在下面查。
            usMarket: z.enum(["yes", "no", "unknown"]).optional(),
            notes: nonBlankString.nullable(),
            logo: brandImageSchema.nullable().optional(),
            icon: brandImageSchema.nullable().optional(),
          })
          .strict(),
      )
      .min(1, { message: "至少要有一个品牌" }),
  })
  .strict();

const modelListSchema = z
  .object({
    kind: z.literal("models"),
    brand: nonBlankString,
    models: z.array(
      z
        .object({
          model: nonBlankString,
          slug: slugSchema,
          officialUrl: httpUrlSchema,
          availability: z.enum(["available", "discontinued", "unknown"]),
          notes: nonBlankString.nullable(),
        })
        .strict(),
    ),
    sources: z.array(sourceEvidenceSchema).min(1, { message: "至少要有一条来源（型号目录页）" }),
  })
  .strict();

function duplicates(values: readonly string[]): Set<string> {
  const seen = new Set<string>();
  const repeated = new Set<string>();
  for (const value of values) {
    const key = value.trim().toLowerCase();
    if (seen.has(key)) repeated.add(key);
    seen.add(key);
  }
  return repeated;
}

/** 品牌清单：产品线要在品类定义的 brandSegments 里（定义里没写就不限）。 */
export function parseBrandList(input: unknown, category: CategoryDefinition): BrandList {
  const parsed = brandListSchema.safeParse(input);
  if (!parsed.success) throw new InputError(issuesFromZod(parsed.error));
  const repeated = duplicates(parsed.data.brands.map((brand) => brand.name));
  const allowed = category.brandSegments;
  const issues: InputIssue[] = [];
  parsed.data.brands.forEach((brand, index) => {
    if (repeated.has(brand.name.trim().toLowerCase())) {
      issues.push({ path: `brands.${String(index)}.name`, message: "品牌重复出现" });
    }
    if (brand.usMarket === undefined && category.requireMarketEvidence !== false) {
      issues.push({ path: `brands.${String(index)}.usMarket`, message: "要写美国能不能买到：yes、no 或 unknown" });
    }
    brand.segments.forEach((segment, segmentIndex) => {
      if (allowed !== undefined && !allowed.includes(segment)) {
        issues.push({
          path: `brands.${String(index)}.segments.${String(segmentIndex)}`,
          message: `只能从 ${allowed.join("、")} 里选`,
        });
      }
    });
  });
  if (issues.length > 0) throw new InputError(issues);
  return {
    kind: "brands",
    brands: parsed.data.brands.map((brand) => ({
      ...brand,
      name: brand.name.trim(),
      usMarket: brand.usMarket ?? null,
      logo: brand.logo ?? null,
      icon: brand.icon ?? null,
    })),
  };
}

export function parseModelList(input: unknown): ModelList {
  const parsed = modelListSchema.safeParse(input);
  if (!parsed.success) throw new InputError(issuesFromZod(parsed.error));
  const repeated = duplicates(parsed.data.models.map((model) => model.slug));
  const issues: InputIssue[] = [];
  parsed.data.models.forEach((model, index) => {
    if (repeated.has(model.slug)) issues.push({ path: `models.${String(index)}.slug`, message: "型号标识重复出现" });
  });
  if (issues.length > 0) throw new InputError(issues);
  return parsed.data;
}

const logoListSchema = z
  .object({
    kind: z.literal("logos"),
    logos: z
      .array(
        z
          .object({
            brand: nonBlankString,
            logo: brandImageSchema.nullable(),
            icon: brandImageSchema.nullable(),
            notes: nonBlankString.nullable(),
          })
          .strict(),
      )
      .min(1, { message: "至少要有一个品牌" }),
  })
  .strict();

export function parseLogoList(input: unknown): BrandLogoList {
  const parsed = logoListSchema.safeParse(input);
  if (!parsed.success) throw new InputError(issuesFromZod(parsed.error));
  const repeated = duplicates(parsed.data.logos.map((entry) => entry.brand));
  const issues: InputIssue[] = [];
  parsed.data.logos.forEach((entry, index) => {
    if (repeated.has(entry.brand.trim().toLowerCase())) {
      issues.push({ path: `logos.${String(index)}.brand`, message: "品牌重复出现" });
    }
    if (entry.logo === null && entry.icon === null && entry.notes === null) {
      issues.push({ path: `logos.${String(index)}`, message: "logo 和 icon 都找不到时，在 notes 里写明找过哪些地方" });
    }
  });
  if (issues.length > 0) throw new InputError(issues);
  return { kind: "logos", logos: parsed.data.logos.map((entry) => ({ ...entry, brand: entry.brand.trim() })) };
}
