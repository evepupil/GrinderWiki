import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

// 站点的翻译说明（sites/<站点>/translation-notes.json，可以没有）：这个站是干什么的、各语言固定怎么译的术语、
// 某种语言在这个站上的别的要求。术语表让一次次补译、几个苦工之间用词一致，复核也照它查。

export interface SiteNotes {
  /** 站点背景，一两句话。 */
  readonly about: string | null;
  /** 术语：英语说法 → 语言代码 → 固定译法。 */
  readonly terms: Readonly<Record<string, Readonly<Record<string, string>>>>;
  /** 某种语言在这个站上的别的要求。 */
  readonly notes: Readonly<Record<string, readonly string[]>>;
}

const EMPTY: SiteNotes = { about: null, terms: {}, notes: {} };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function loadSiteNotes(siteDirectory: string): SiteNotes {
  const file = path.join(siteDirectory, "translation-notes.json");
  if (!existsSync(file)) return EMPTY;
  const raw: unknown = JSON.parse(readFileSync(file, "utf8"));
  if (!isRecord(raw)) throw new Error(`${file} 要写成一个 JSON 对象`);
  const about = raw["about"];
  const terms: Record<string, Record<string, string>> = {};
  for (const [english, byLocale] of Object.entries(isRecord(raw["terms"]) ? raw["terms"] : {})) {
    if (!isRecord(byLocale)) throw new Error(`${file} 的术语「${english}」要写成 { 语言代码: 译法 }`);
    terms[english] = Object.fromEntries(
      Object.entries(byLocale).map(([locale, translation]) => {
        if (typeof translation !== "string")
          throw new Error(`${file} 的术语「${english}」在 ${locale} 下要写成一段文字`);
        return [locale, translation];
      }),
    );
  }
  const notes: Record<string, string[]> = {};
  for (const [locale, list] of Object.entries(isRecord(raw["notes"]) ? raw["notes"] : {})) {
    if (!Array.isArray(list) || !list.every((item): item is string => typeof item === "string")) {
      throw new Error(`${file} 的 notes.${locale} 要写成一列文字`);
    }
    notes[locale] = list;
  }
  return { about: typeof about === "string" ? about : null, terms, notes };
}

/** 这种语言的术语清单，每条一行：英语说法 → 固定译法。 */
export function termLines(notes: SiteNotes, locale: string): string[] {
  return Object.entries(notes.terms).flatMap(([english, byLocale]) => {
    const translation = byLocale[locale];
    return translation === undefined ? [] : [`- ${english} → ${translation}`];
  });
}
