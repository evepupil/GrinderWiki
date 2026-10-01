import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import type { SiteContext } from "../site-config.js";
import type { TranslateLayout } from "./layout.js";
import type { CommandRunner } from "./runner.js";

// 查漏：让网站的翻译体检（apps/site/scripts/check-translations.ts）对照原文，列出一种语言还缺哪些译文。
// 「什么算漏」只在体检里定一处，这里读它写出的 JSON。

export interface FileGap {
  readonly file: string;
  readonly exists: boolean;
  readonly problems: readonly string[];
  /** 还没翻的句子的路径，一段一段分开。 */
  readonly missingPaths: readonly (readonly string[])[];
  /** 原文改过、译文还是旧的句子的路径（过期，要重翻）。 */
  readonly stalePaths: readonly (readonly string[])[];
}

export interface PhraseGap {
  readonly value: string;
  readonly parameter: string;
  readonly products: number;
}

export interface LocaleGap {
  readonly locale: string;
  readonly tag: string;
  readonly ui: FileGap;
  readonly site: FileGap;
  /** null：没法查（数据没导出，或导出的是别的站），原因在 dataNote。 */
  readonly values: { readonly total: number; readonly missing: readonly PhraseGap[] } | null;
  readonly countries: { readonly missing: readonly string[]; readonly codes: readonly string[] } | null;
  readonly dataNote: string | null;
}

type Json = Record<string, unknown>;

function record(value: unknown, where: string): Json {
  if (typeof value !== "object" || value === null || Array.isArray(value))
    throw new Error(`体检结果的 ${where} 格式不对`);
  return value as Json;
}

function strings(value: unknown, where: string): string[] {
  if (!Array.isArray(value) || !value.every((item): item is string => typeof item === "string")) {
    throw new Error(`体检结果的 ${where} 要是一列文字`);
  }
  return value;
}

function fileGap(value: unknown, where: string): FileGap {
  const data = record(value, where);
  const paths = (name: "missingPaths" | "stalePaths"): string[][] => {
    const list = data[name];
    if (!Array.isArray(list)) throw new Error(`体检结果的 ${where}.${name} 要是一列路径`);
    return list.map((item, index) => strings(item, `${where}.${name}[${String(index)}]`));
  };
  return {
    file: String(data["file"]),
    exists: data["exists"] === true,
    problems: strings(data["problems"], `${where}.problems`),
    missingPaths: paths("missingPaths"),
    stalePaths: paths("stalePaths"),
  };
}

function phraseGap(value: unknown): PhraseGap {
  const data = record(value, "values.missing");
  const { value: text, parameter, products } = data;
  if (typeof text !== "string" || typeof parameter !== "string" || typeof products !== "number") {
    throw new Error("体检结果的 values.missing 里有一项格式不对");
  }
  return { value: text, parameter, products };
}

function localeList(text: string): Json[] {
  const root = record(JSON.parse(text), "最外层");
  const list = root["locales"];
  if (!Array.isArray(list)) throw new Error("体检结果里没有 locales");
  return list.map((item) => record(item, "locales"));
}

/** 读体检写的 JSON，取出这种语言那一份。 */
export function parseGapReport(text: string, locale: string): LocaleGap {
  const found = localeList(text).find((item) => item["locale"] === locale);
  if (found === undefined) throw new Error(`体检结果里没有语言 ${locale}`);
  return localeGap(found, locale);
}

/** 读体检写的 JSON，取出每种语言的那一份（体检时用了 --locale all）。 */
export function parseGapReports(text: string): LocaleGap[] {
  return localeList(text).map((item) => localeGap(item, String(item["locale"])));
}

function localeGap(found: Json, locale: string): LocaleGap {
  const values = found["values"] === null ? null : record(found["values"], "values");
  const countries = found["countries"] === null ? null : record(found["countries"], "countries");
  const note = found["dataNote"];
  return {
    locale,
    tag: String(found["tag"]),
    ui: fileGap(found["ui"], "ui"),
    site: fileGap(found["site"], "site"),
    values:
      values === null
        ? null
        : {
            total: Number(values["total"]),
            missing: Array.isArray(values["missing"]) ? values["missing"].map(phraseGap) : [],
          },
    countries:
      countries === null
        ? null
        : {
            missing: strings(countries["missing"], "countries.missing"),
            codes: strings(countries["codes"], "countries.codes"),
          },
    dataNote: typeof note === "string" ? note : null,
  };
}

/**
 * 一次体检站点开了的、默认语言以外的全部语言（导出后看欠账、发布前拦截用）。
 * 体检没跑出结果时抛错，由调用方决定是提醒还是拦下。
 */
export function checkAllGaps(context: SiteContext, run: CommandRunner, layout: TranslateLayout): LocaleGap[] {
  const jsonFile = path.join(layout.ledgerDirectory, "gaps-all.json");
  mkdirSync(path.dirname(jsonFile), { recursive: true });
  rmSync(jsonFile, { force: true });
  const { output } = run(
    "pnpm",
    [
      "-s",
      "tsx",
      "apps/site/scripts/check-translations.ts",
      "--site",
      context.siteId,
      "--locale",
      "all",
      "--json",
      jsonFile,
    ],
    { cwd: context.projectRoot, timeoutSeconds: 300 },
  );
  if (!existsSync(jsonFile)) throw new Error(`翻译体检没有跑出结果：\n${output.trim()}`);
  return parseGapReports(readFileSync(jsonFile, "utf8"));
}

/** 跑一遍体检，返回这种语言的缺口。体检有「必须改」的问题时退出码不是 0，照样读结果。 */
export function checkGaps(
  context: SiteContext,
  run: CommandRunner,
  layout: TranslateLayout,
  locale: string,
  tag: string,
): LocaleGap {
  const jsonFile = path.join(layout.workDirectory(locale), "gaps.json");
  mkdirSync(path.dirname(jsonFile), { recursive: true });
  // 上一次的结果不能留着：这次体检没跑出来时，读到旧的等于说谎。
  rmSync(jsonFile, { force: true });
  const { output } = run(
    "pnpm",
    [
      "-s",
      "tsx",
      "apps/site/scripts/check-translations.ts",
      "--site",
      context.siteId,
      "--locale",
      locale,
      "--tag",
      tag,
      "--json",
      jsonFile,
    ],
    { cwd: context.projectRoot, timeoutSeconds: 300 },
  );
  if (!existsSync(jsonFile)) throw new Error(`翻译体检没有跑出结果：\n${output.trim()}`);
  return parseGapReport(readFileSync(jsonFile, "utf8"), locale);
}
