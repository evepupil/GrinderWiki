import { z } from "zod";

// 一个参数值的几种形态，和旧库导出的数据一一对应。
const numberSpec = z.object({ kind: z.literal("number"), value: z.number(), unit: z.string().optional() });
const rangeSpec = z.object({
  kind: z.literal("range"),
  min: z.number(),
  max: z.number(),
  unit: z.string().optional(),
});
const textSpec = z.object({ kind: z.literal("text"), value: z.string() });
const enumSpec = z.object({ kind: z.literal("enum"), value: z.string() });
const booleanSpec = z.object({ kind: z.literal("boolean"), value: z.boolean() });
const multiselectSpec = z.object({ kind: z.literal("multiselect"), value: z.array(z.string()) });

export const specSchema = z.discriminatedUnion("kind", [
  numberSpec,
  rangeSpec,
  textSpec,
  enumSpec,
  booleanSpec,
  multiselectSpec,
]);

const imageSchema = z.object({
  src: z.string().min(1),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  alt: z.string(),
  /** 图片完全不透明（白底、灰底照片）时铺满图块，透明底的图四周留白。 */
  opaque: z.boolean(),
});

export const productSchema = z.object({
  slug: z.string().min(1),
  brand: z.string().min(1),
  model: z.string().min(1),
  aliases: z.array(z.string()),
  availability: z.enum(["available", "discontinued", "unknown"]),
  officialUrl: z.url(),
  image: imageSchema.nullable(),
  specs: z.record(z.string(), specSchema),
});

export const catalogSchema = z.object({ products: z.array(productSchema) });

export type Spec = z.infer<typeof specSchema>;
export type Product = z.infer<typeof productSchema>;

/** 数值范围，两端都含。 */
export interface NumericRange {
  min: number;
  max: number;
}
