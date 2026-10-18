import { z } from "zod";

// 各类资料共用的基础检查：非空文字、日期、网址、来源。

export const nonBlankString = z.string().refine((value) => value.trim().length > 0, {
  message: "不能为空",
});

function hasValidCalendarDate(year: number, month: number, day: number): boolean {
  const expected = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  const date = new Date(`${expected}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === expected;
}

/** 只认 ISO 日期（2026-09-29）或带时区的 ISO 时间。 */
export function isValidDateValue(value: string): boolean {
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (dateOnly !== null) {
    return hasValidCalendarDate(Number(dateOnly[1]), Number(dateOnly[2]), Number(dateOnly[3]));
  }

  const dateTime = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(?:Z|([+-])(\d{2}):(\d{2}))$/i.exec(
    value,
  );
  if (dateTime === null) return false;

  const [, year, month, day, hour, minute, second, , offsetHour, offsetMinute] = dateTime;
  if (!hasValidCalendarDate(Number(year), Number(month), Number(day))) return false;
  if (Number(hour) > 23 || Number(minute) > 59 || Number(second) > 59) return false;
  if (offsetHour !== undefined && (Number(offsetHour) > 23 || Number(offsetMinute) > 59)) return false;
  return Number.isFinite(new Date(value).getTime());
}

export function isValidHttpUrl(value: string): boolean {
  if (value !== value.trim()) return false;
  try {
    const url = new URL(value);
    return (url.protocol === "http:" || url.protocol === "https:") && url.hostname.length > 0;
  } catch {
    return false;
  }
}

export const httpUrlSchema = z.string().refine(isValidHttpUrl, { message: "必须是 http 或 https 网址" });

export const slugSchema = z
  .string()
  .regex(/^[a-z0-9][a-z0-9-]{0,95}$/, { message: "只能用小写字母、数字和连字符，例如 baratza-encore-esp" });

const sourceFields = {
  url: httpUrlSchema,
  title: nonBlankString,
  retrievedAt: z.string().refine(isValidDateValue, { message: "必须是 ISO 日期，例如 2026-09-29" }),
  excerpt: nonBlankString,
};

/** 品牌、型号目录、图片、在售和市场证明这些来源：只能是官方、零售商或新闻稿。 */
export const sourceEvidenceSchema = z
  .object({
    ...sourceFields,
    kind: z.enum(["official", "retailer", "press"], {
      message: "只能是 official（官方）、retailer（零售商）或 press（新闻稿）",
    }),
  })
  .strict();

/** 参数值的来源：多一种 review（测评站），站点的品类定义开了才收（功能 1.5，检查在 normalizeFact）。 */
export const factSourceSchema = z
  .object({
    ...sourceFields,
    kind: z.enum(["official", "retailer", "press", "review"], {
      message: "只能是 official（官方）、retailer（零售商）、press（新闻稿）或 review（测评站，站点开了才能用）",
    }),
  })
  .strict();

export function isValidSourceEvidence(value: unknown): boolean {
  return sourceEvidenceSchema.safeParse(value).success;
}
