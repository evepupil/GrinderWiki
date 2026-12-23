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
  /** 不透明图的底色；宽幅大图里居中放方图时用它铺满四周。透明图为 null。 */
  background: z
    .string()
    .regex(/^#[0-9a-f]{6}$/)
    .nullable(),
});

/**
 * 一个来源网页；同一网址只记一次（功能 6.4、18.2）。
 * kind：official 官方、retailer 零售商、press 新闻稿、review 站点名单里的测评站（功能 1.5）。
 */
const sourceSchema = z.object({
  url: z.url(),
  title: z.string().min(1),
  retrievedAt: z.iso.date(),
  kind: z.enum(["official", "retailer", "press", "review"]).default("official"),
});

/** 某个参数引用了哪个来源，以及来源原文的摘录。 */
const citationSchema = z.object({
  source: z.number().int().nonnegative(),
  quote: z.string(),
});

const relationsSchema = z.object({
  series: z.string().min(1).nullable().default(null),
  family: z.string().min(1).nullable().default(null),
  previousSlug: z.string().min(1).nullable().default(null),
  variantSlugs: z.array(z.string().min(1)).default([]),
});

export const productSchema = z
  .object({
    slug: z.string().min(1),
    brand: z.string().min(1),
    model: z.string().min(1),
    aliases: z.array(z.string()),
    availability: z.enum(["available", "discontinued", "unknown"]),
    officialUrl: z.url(),
    image: imageSchema.nullable(),
    /** 全部产品图，第一张就是主图 image；老的数据文件里没有这一项时为空，产品页退回只显示主图。 */
    gallery: z.array(imageSchema).default([]),
    specs: z.record(z.string(), specSchema),
    sources: z.array(sourceSchema),
    citations: z.record(z.string(), z.array(citationSchema)),
    /** 几个来源说法不一、暂时不显示的参数键；页面上这些参数写「来源说法不一」，其余没有值的才写「未公开」。 */
    disputed: z.array(z.string()).default([]),
    /** 同系列、上一代、同型号其他版本；旧数据文件里没有这一项时为空。 */
    relations: relationsSchema.nullable().default(null),
  })
  .refine(
    (p) => Object.values(p.citations).every((list) => list.every((c) => c.source < p.sources.length)),
    "citation points to a missing source",
  );

/** 品牌标志图：tone 是标志本身的深浅，light（白标）要配深色底块。 */
const brandMarkSchema = z.object({
  src: z.string().min(1),
  width: z.number().int().positive(),
  height: z.number().int().positive(),
  tone: z.enum(["dark", "light"]),
});

/** 品牌资料：官网、所在国家（两位国家代码）、横版标志和方形小图标。 */
const brandRecordSchema = z.object({
  name: z.string().min(1),
  website: z.url().nullable(),
  country: z
    .string()
    .regex(/^[A-Z]{2}$/)
    .nullable(),
  logo: brandMarkSchema.nullable(),
  icon: brandMarkSchema.nullable(),
});

export const catalogSchema = z.object({
  products: z.array(productSchema),
  brands: z.array(brandRecordSchema).default([]),
});

export type Spec = z.infer<typeof specSchema>;
/** 一款产品；brandCountry 是读数据时按品牌资料补上的品牌所在国家。 */
export type Product = z.infer<typeof productSchema> & { brandCountry: string | null };
export type BrandRecord = z.infer<typeof brandRecordSchema>;
export type BrandMark = z.infer<typeof brandMarkSchema>;
export type Source = z.infer<typeof sourceSchema>;

/** 数值范围，两端都含。 */
export interface NumericRange {
  min: number;
  max: number;
}
