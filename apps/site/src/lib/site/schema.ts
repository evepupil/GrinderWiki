import { z } from "zod";

// 导出命令写给网站的站点包（src/data/site.json）的格式。站点包里是这个站自己的全部东西：
// 站名和语言、参数定义、网站怎么展示（display.json）、各语言文字、站标。网站代码里不写任何品类的内容。
// 构建时按这里检查一遍，站点包写错了构建直接失败，并指出是哪个字段。

const idSchema = z.string().regex(/^[a-z0-9][a-z0-9-]*$/);
/** 语言文件里一条文字的名字，例如 burrSize。 */
const messageNameSchema = z.string().regex(/^[A-Za-z][A-Za-z0-9_-]*$/);
const paramKeySchema = z.string().regex(/^[a-z][a-z0-9_]*$/);

export const localeSchema = z.object({
  code: z.string().min(2),
  tag: z.string().min(2),
  label: z.string().min(1),
  units: z.enum(["us", "metric"]),
  /** false：发布构建里先不带这种语言（功能 13.2）。 */
  published: z.boolean().optional(),
});

const siteConfigSchema = z.object({
  id: idSchema,
  name: z.string().min(1),
  /** 正式域名，不带结尾斜杠，例如 https://example.com；还没定时为空，网址都写成相对的。 */
  origin: z.string().nullable(),
  contactEmail: z.string().nullable(),
  accentColor: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  accentColorDark: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  adsEnabled: z.boolean(),
  defaultLocale: z.string().min(2),
  locales: z.array(localeSchema).min(1),
  workerName: z.string().optional(),
  /** true：第一次打开时先确认已满 18 岁（功能 16.10）。 */
  ageGate: z.boolean().optional(),
  /** 数据集发布到的 GitHub 仓库（用户名/仓库名）。 */
  githubRepo: z.string().optional(),
  /** Google Analytics 4 衡量 ID（G-XXXXXXXXXX）；不写时不加载。 */
  gaMeasurementId: z
    .string()
    .regex(/^G-[A-Z0-9]{6,20}$/)
    .optional(),
});

/** 品类定义里的参数：类型、存储单位、可选值、格式要求（来自 category.json）。 */
const parameterSchema = z.object({
  key: paramKeySchema,
  type: z.enum(["number", "text", "boolean", "enum", "multiselect"]),
  unit: z.string().nullable(),
  options: z.array(z.string()),
  format: z.enum(["url", "country"]).optional(),
});

/**
 * 参数在网页上的显示方式。不写时按类型推：选项、多选、是非、文字、国家、网址、年份；
 * 数值按存储单位推：克是重量（mass），毫米是尺寸（length），其他单位原样带单位显示（number）。
 * capacity 是按盎司和克显示的容量，millimeters 是不换算、一律写毫米的尺寸（例如磨盘直径）；
 * currency 是标价（存储单位 USD 或 JPY，按语言写货币符号，中文页的日元写成「日元」），duration 是时长（保修期限，存成月，整年的写成年、其余写成月）。
 */
export const displayKindSchema = z.enum([
  "option",
  "list",
  "flag",
  "text",
  "country",
  "url",
  "year",
  "number",
  "mass",
  "capacity",
  "length",
  "millimeters",
  "currency",
  "duration",
]);

/**
 * 一个条件：参数 → 值。选项参数写选项值，多选参数写其中一项（包含就算），是非参数写 true/false，
 * 数值参数写 { atLeast } 或 { atMost }，比较的是数值的上限（厂家给范围时取大的一端）。
 */
const conditionValueSchema = z.union([
  z.string(),
  z.boolean(),
  z
    .object({ atLeast: z.number().optional(), atMost: z.number().optional() })
    .strict()
    .refine((range) => range.atLeast !== undefined || range.atMost !== undefined, "至少写 atLeast 或 atMost"),
]);
export const conditionSchema = z.record(paramKeySchema, conditionValueSchema);

const parameterDisplaySchema = z
  .object({
    display: displayKindSchema.optional(),
    /** 数值越大还是越小算更好：对比页标更优值、排行、同类之最按它排。 */
    better: z.enum(["higher", "lower"]).optional(),
    /** 参数表里是否画同类位置刻度（功能 10.1）。 */
    position: z.boolean().optional(),
    /** 满足条件的产品用不上这个参数（例如电动磨没有摇把）：产品页不显示这一行，对比页和列表里写「不适用」。 */
    hideWhen: conditionSchema.optional(),
  })
  .strict();

const iconNameSchema = z.string().regex(/^[a-z0-9-]+$/);

const sceneSchema = z
  .object({
    id: idSchema,
    icon: iconNameSchema,
    when: conditionSchema,
  })
  .strict();

const filterSchema = z.union([
  z.object({ builtin: z.enum(["brands", "countries", "availability"]) }).strict(),
  z
    .object({
      /** 写进网址的名字，例如 type、burr。 */
      id: idSchema,
      param: paramKeySchema,
      /** choice：几选一（选项参数）；range：分布图加双滑块（数值参数）；feature：只看有这项的（是非参数）。 */
      control: z.enum(["choice", "range", "feature"]),
      /** 滑块一格多少，按存储单位算。 */
      step: z.number().positive().optional(),
      icon: iconNameSchema.optional(),
    })
    .strict(),
]);

const sortFieldSchema = z
  .object({
    /** 网址里的写法，例如 weight 对应 weight-asc、weight-desc。 */
    id: idSchema,
    param: paramKeySchema,
    /** 常用的方向排在前面，表格列头第一次点按它排。 */
    first: z.enum(["asc", "desc"]),
  })
  .strict();

const highlightSchema = z.discriminatedUnion("kind", [
  z
    .object({
      id: idSchema,
      /** value：有这项数值就写一条，可以带同类位置。 */
      kind: z.literal("value"),
      param: paramKeySchema,
      position: z.boolean().optional(),
      icon: iconNameSchema,
      iconBy: z
        .object({ param: paramKeySchema, icons: z.record(z.string(), iconNameSchema) })
        .strict()
        .optional(),
    })
    .strict(),
  z
    .object({
      id: idSchema,
      /** option：按选项值各写一条，例如无级调节、有档调节。 */
      kind: z.literal("option"),
      param: paramKeySchema,
      /** 这些选项值下，另一个参数有值时用它的原话当说明，例如档位数。 */
      detail: z
        .object({ param: paramKeySchema, for: z.array(z.string()) })
        .strict()
        .optional(),
      icons: z.record(z.string(), iconNameSchema),
    })
    .strict(),
  z
    .object({
      id: idSchema,
      /** flag：是非参数为「是」时写一条，例如带称重。 */
      kind: z.literal("flag"),
      param: paramKeySchema,
      icon: iconNameSchema,
    })
    .strict(),
  z
    .object({
      id: idSchema,
      /** scene：属于某个场景、而且这项有值时写一条，例如便携手摇写重量。 */
      kind: z.literal("scene"),
      scene: idSchema,
      param: paramKeySchema,
      icon: iconNameSchema,
    })
    .strict(),
]);

const questionSchema = z
  .object({
    id: idSchema,
    /** 问答要用到的参数，答案模板里按参数名取值。 */
    params: z.array(paramKeySchema).min(1),
    /** 这些参数里至少一项有值才出这道题；不写时要求第一项有值。 */
    requireAny: z.array(paramKeySchema).optional(),
    /** 某个参数只在满足条件时才算作答案的来源。 */
    citeOnly: z.record(paramKeySchema, conditionSchema).optional(),
  })
  .strict();

export const displaySchema = z
  .object({
    /** 参数表的分组和顺序；网站上显示哪些参数也以这里为准。 */
    specGroups: z
      .array(
        z
          .object({
            id: idSchema,
            parameters: z.array(paramKeySchema).min(1),
            /** 满足条件时整组不显示，例如手摇磨不显示电气一组。 */
            hideWhen: conditionSchema.optional(),
          })
          .strict(),
      )
      .min(1),
    parameters: z.record(paramKeySchema, parameterDisplaySchema).default({}),
    /** 首页图标条里的场景（功能 1.1、7.8）。「全部」由模板自带。 */
    scenes: z.array(sceneSchema),
    /** 筛选面板的分组和顺序（功能 7.2～7.9）；品牌、品牌国家、在售状态是模板自带的，写在这里决定位置。 */
    filters: z.array(filterSchema),
    /** 顶栏搜索框里除了型号搜索之外的两段（功能 9.4）。 */
    search: z
      .object({
        segments: z.array(
          z
            .object({
              filter: idSchema,
              presets: z.array(z.object({ id: idSchema, min: z.number(), max: z.number() }).strict()).optional(),
            })
            .strict(),
        ),
      })
      .strict(),
    /** 排序：newest 是「新款在前」按哪个年份参数排（不写就按品牌和型号排），fields 是能排序的数值参数。 */
    sort: z
      .object({
        newest: paramKeySchema.optional(),
        fields: z.array(sortFieldSchema),
      })
      .strict(),
    table: z.object({ columns: z.array(paramKeySchema), defaults: z.array(paramKeySchema) }).strict(),
    home: z
      .object({
        sections: z.array(z.object({ scene: idSchema, sort: z.string() }).strict()),
      })
      .strict(),
    /**
     * 产品卡片：标题右边的数值、两行灰字（@brand 表示品牌名）、加粗的一行。
     * 灰字默认写选项名或数值；想换说法时在语言文件 phrases.card.<参数> 里写一句。
     */
    card: z
      .object({
        headline: paramKeySchema,
        lines: z.array(z.array(z.string())),
        emphasis: paramKeySchema,
      })
      .strict(),
    /** 对比页「添加一款」列表里型号下面那行灰字，写法同卡片灰字。 */
    picker: z.array(z.string()),
    /** 产品页右侧参数卡：大号的数值、四格、手机底部条的第二行、说明书链接。 */
    keyFacts: z
      .object({
        headline: paramKeySchema,
        fallback: paramKeySchema,
        cells: z.array(paramKeySchema),
        secondary: paramKeySchema,
        manual: paramKeySchema.optional(),
      })
      .strict(),
    /** 产品页副标题下面的一行关键参数。 */
    summaryLine: z.array(paramKeySchema),
    highlights: z.array(highlightSchema),
    questions: z.array(questionSchema),
    /** 同类之最标签按这个顺序先到先得，每款最多一个。 */
    superlatives: z.array(paramKeySchema),
    rankings: z
      .object({
        size: z.number().int().positive(),
        scopes: z.array(z.object({ id: idSchema, scene: idSchema.optional(), suffix: z.string() }).strict()).min(1),
        metrics: z.array(z.object({ param: paramKeySchema, slug: idSchema }).strict()),
        /** 榜单每行型号下面那行灰字，排的是哪项就不再写哪项。 */
        facts: z.array(z.string()),
      })
      .strict(),
    /** 对比页自动写的主要差异：哪些选项、数值、是非参数参与。 */
    differences: z
      .object({
        options: z.array(paramKeySchema),
        numbers: z.array(paramKeySchema),
        flags: z.array(paramKeySchema),
      })
      .strict(),
    /** 相近型号怎么算：选项不同罚多少分，数值差多少罚多少分，缺值罚多少分。 */
    similarity: z
      .object({
        options: z.array(z.object({ param: paramKeySchema, weight: z.number() }).strict()),
        numbers: z.array(
          z
            .object({
              param: paramKeySchema,
              scale: z.enum(["linear", "log"]),
              weight: z.number(),
              missing: z.number(),
            })
            .strict(),
        ),
        minFacts: z.number().int().nonnegative(),
      })
      .strict(),
    /** 同类位置按哪个选项参数分同类（例如电动、手摇分开比），同类不到几款不说。 */
    position: z.object({ peers: paramKeySchema, minPeers: z.number().int().positive() }).strict(),
    glossary: z
      .object({
        /** 术语页底部「按这个参数看」的入口：按场景，或按排序（label 是文字里的键）。 */
        links: z.record(
          paramKeySchema,
          z.array(
            z.union([
              z.object({ scene: idSchema }).strict(),
              z.object({ sort: z.string(), label: messageNameSchema }).strict(),
            ]),
          ),
        ),
      })
      .strict(),
  })
  .strict();

/** 各语言文字：嵌套的对象，末端是一句话（ICU 消息格式）或几段话组成的数组。 */
export type MessageTree = { [key: string]: string | readonly string[] | MessageTree };
export const messageTreeSchema: z.ZodType<MessageTree> = z.lazy(() =>
  z.record(z.string(), z.union([z.string(), z.array(z.string()), messageTreeSchema])),
);

export const siteBundleSchema = z.object({
  formatVersion: z.literal(1),
  site: siteConfigSchema,
  parameters: z.array(parameterSchema),
  display: displaySchema,
  messages: z.record(z.string(), messageTreeSchema),
  /** 站标（跟随主色的单色矢量图）和数值前的小图标，SVG 原文。 */
  icons: z.object({ mark: z.string().min(1), headline: z.string().nullable() }),
});

export type SiteBundle = z.infer<typeof siteBundleSchema>;
export type SiteLocale = z.infer<typeof localeSchema>;
export type DisplayConfig = z.infer<typeof displaySchema>;
export type DisplayKind = z.infer<typeof displayKindSchema>;
export type Condition = z.infer<typeof conditionSchema>;
export type SceneConfig = z.infer<typeof sceneSchema>;
export type FilterConfig = z.infer<typeof filterSchema>;
export type SortFieldConfig = z.infer<typeof sortFieldSchema>;
export type HighlightConfig = z.infer<typeof highlightSchema>;
export type QuestionConfig = z.infer<typeof questionSchema>;
