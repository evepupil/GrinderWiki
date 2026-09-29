import { z } from "zod";
import { COUNTRY_CODE_MESSAGE, isCountryCode } from "../countries.js";
import { InputError, issuesFromZod, type InputIssue } from "../issues.js";
import type { BrandList, ModelList } from "../types.js";
import { httpUrlSchema, nonBlankString, slugSchema, sourceEvidenceSchema } from "./primitives.js";

// 第 1 步交回的品牌清单（kind: "brands"）和第 2 步交回的型号清单（kind: "models"）。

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
            segments: z.array(z.enum(["electric", "manual"])).min(1, { message: "至少写一类：electric 或 manual" }),
            usMarket: z.enum(["yes", "no", "unknown"]),
            notes: nonBlankString.nullable(),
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

export function parseBrandList(input: unknown): BrandList {
  const parsed = brandListSchema.safeParse(input);
  if (!parsed.success) throw new InputError(issuesFromZod(parsed.error));
  const repeated = duplicates(parsed.data.brands.map((brand) => brand.name));
  const issues: InputIssue[] = [];
  parsed.data.brands.forEach((brand, index) => {
    if (repeated.has(brand.name.trim().toLowerCase())) {
      issues.push({ path: `brands.${String(index)}.name`, message: "品牌重复出现" });
    }
  });
  if (issues.length > 0) throw new InputError(issues);
  return {
    kind: "brands",
    brands: parsed.data.brands.map((brand) => ({ ...brand, name: brand.name.trim() })),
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
