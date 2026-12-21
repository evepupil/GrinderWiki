import { z } from "zod";
import { InputError, issuesFromZod } from "../issues.js";
import type { SiteConfig, SiteLocale } from "../types.js";
import { httpUrlSchema } from "./primitives.js";

// 站点配置 sites/<站点>/site.json：站名、正式域名、联系邮箱、主色、广告开关、开哪几种语言，
// 以及发布到哪个 Cloudflare Worker、哪几种语言已经上线。

const colorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/, { message: "颜色要写成 #RRGGBB" });

/** 一种语言：网址前缀、语言标签、语言切换里显示的名字、用美国习惯单位还是公制、上没上线。 */
const localeSchema = z
  .object({
    /** 网址前缀，例如 de 对应 /de/…；默认语言不加前缀。 */
    code: z.string().regex(/^[a-z]{2,3}(-[a-z0-9]{2,8})?$/, { message: "语言代码写成小写，例如 en、de、pt-br" }),
    /** 标准语言标签，例如 en-US、de-DE，排数字、日期和国家名用。 */
    tag: z.string().regex(/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/, { message: "语言标签写成例如 en-US、de-DE" }),
    /** 语言切换里显示的名字，用这种语言自己写，例如 Deutsch。 */
    label: z.string().min(1),
    /** us：美国习惯单位、括号带公制；metric：只显示公制（功能 13.7）。 */
    units: z.enum(["us", "metric"]),
    /** false：本机照常能看，发布到线上时先不带（功能 13.2）。不写算上线。 */
    published: z.boolean().optional(),
  })
  .strict();

const siteSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/),
    name: z.string().min(1),
    origin: httpUrlSchema.nullable(),
    contactEmail: z.email().nullable(),
    /** 主色：站标、搜索按钮；深色主题用 accentColorDark。 */
    accentColor: colorSchema,
    accentColorDark: colorSchema,
    adsEnabled: z.boolean(),
    /** 默认语言的网址不加前缀，例如英语页是 /specs/…，德语页是 /de/specs/…。 */
    defaultLocale: z.string().min(1),
    locales: z.array(localeSchema).min(1),
    /** Cloudflare Worker 的名字：小写字母、数字、连字符，也是临时网址 <名字>.<账号子域>.workers.dev 的前缀。 */
    workerName: z
      .string()
      .regex(/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/, {
        message: "名字只能用小写字母、数字和连字符，最长 63 个字符",
      })
      .optional(),
    /** true：第一次打开时先确认已满 18 岁（功能 16.10，成人用品这类站用）。不写算不要。 */
    ageGate: z.boolean().optional(),
    /** 数据集发布到的 GitHub 仓库，格式为 用户名/仓库名；不写时不触发发布。 */
    githubRepo: z
      .string()
      .regex(/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?\/(?!\.{1,2}$)[A-Za-z0-9._-]{1,100}$/, {
        message: "GitHub 仓库要写成 用户名/仓库名，例如 owner/repo",
      })
      .refine((value) => !value.endsWith(".git"), {
        message: "GitHub 仓库不要带 .git 后缀，直接写 用户名/仓库名",
      })
      .optional(),
    /** Google Analytics 4 衡量 ID，格式为 G-XXXXXXXXXX；不写时不加载统计脚本。 */
    gaMeasurementId: z
      .string()
      .regex(/^G-[A-Z0-9]{6,20}$/, {
        message: "GA4 衡量 ID 要写成 G- 开头加 6～20 位大写字母或数字，例如 G-XXXXXXXXXX",
      })
      .optional(),
  })
  .strict()
  .superRefine((site, context) => {
    const codes = new Set<string>();
    site.locales.forEach((locale, index) => {
      if (codes.has(locale.code)) {
        context.addIssue({ code: "custom", path: ["locales", index, "code"], message: "语言重复" });
      }
      codes.add(locale.code);
    });
    const defaultIndex = site.locales.findIndex((locale) => locale.code === site.defaultLocale);
    if (defaultIndex === -1) {
      context.addIssue({ code: "custom", path: ["defaultLocale"], message: "默认语言要在 locales 里" });
    } else if (site.locales[defaultIndex]?.published === false) {
      context.addIssue({
        code: "custom",
        path: ["locales", defaultIndex, "published"],
        message: "默认语言在根目录，发布时不能不带它",
      });
    }
    if (site.origin !== null && URL.canParse(site.origin) && new URL(site.origin).pathname !== "/") {
      context.addIssue({
        code: "custom",
        path: ["origin"],
        message: "正式域名只写到域名为止，例如 https://example.com",
      });
    }
  });

export function parseSite(input: unknown): SiteConfig {
  const parsed = siteSchema.safeParse(input);
  if (!parsed.success) throw new InputError(issuesFromZod(parsed.error));
  const { locales, workerName, origin, ageGate, githubRepo, gaMeasurementId, ...base } = parsed.data;
  return {
    ...base,
    // 正式域名统一不带结尾的斜杠，拼网址时直接接路径。
    origin: origin === null ? null : new URL(origin).origin,
    locales: locales.map(({ published, ...locale }): SiteLocale => ({
      ...locale,
      ...(published === undefined ? {} : { published }),
    })),
    ...(workerName === undefined ? {} : { workerName }),
    ...(ageGate === undefined ? {} : { ageGate }),
    ...(githubRepo === undefined ? {} : { githubRepo }),
    ...(gaMeasurementId === undefined ? {} : { gaMeasurementId }),
  };
}

/** 发布到线上的语言：没写 published: false 的都算（功能 13.2）。 */
export function publishedLocales(site: SiteConfig): readonly SiteLocale[] {
  return site.locales.filter((locale) => locale.published !== false);
}
