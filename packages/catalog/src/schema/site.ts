import { z } from "zod";
import { InputError, issuesFromZod } from "../issues.js";
import type { SiteConfig } from "../types.js";
import { httpUrlSchema } from "./primitives.js";

// 站点配置 sites/<站点>/site.json：站名、正式域名、联系邮箱、主色、广告开关，以及网站开哪几种语言。

const colorSchema = z.string().regex(/^#[0-9a-fA-F]{6}$/, { message: "颜色要写成 #RRGGBB" });

/** 一种语言：网址前缀、语言标签、语言切换里显示的名字、用美国习惯单位还是公制。 */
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
    if (!codes.has(site.defaultLocale)) {
      context.addIssue({ code: "custom", path: ["defaultLocale"], message: "默认语言要在 locales 里" });
    }
  });

export function parseSite(input: unknown): SiteConfig {
  const parsed = siteSchema.safeParse(input);
  if (!parsed.success) throw new InputError(issuesFromZod(parsed.error));
  return parsed.data;
}
