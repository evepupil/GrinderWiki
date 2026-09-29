import { z } from "zod";
import { InputError, issuesFromZod } from "../issues.js";
import type { SiteConfig } from "../types.js";
import { httpUrlSchema } from "./primitives.js";

// 站点配置 sites/<站点>/site.json：站名、正式域名、联系邮箱、主色、广告开关。

const siteSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/),
    name: z.string().min(1),
    locale: z.literal("en-US"),
    origin: httpUrlSchema.nullable(),
    contactEmail: z.email().nullable(),
    accentColor: z.string().regex(/^#[0-9a-fA-F]{6}$/, { message: "主色要写成 #RRGGBB" }),
    adsEnabled: z.boolean(),
  })
  .strict();

export function parseSite(input: unknown): SiteConfig {
  const parsed = siteSchema.safeParse(input);
  if (!parsed.success) throw new InputError(issuesFromZod(parsed.error));
  return parsed.data;
}
