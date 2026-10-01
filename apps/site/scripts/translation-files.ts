import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { catalogSchema } from "../src/lib/catalog/types";
import {
  collectValuePhrases,
  defaultTextDisplay,
  isPhraseDisplay,
  type ValuePhrase,
} from "../src/lib/i18n/value-phrases";
import { siteBundleSchema, type MessageTree } from "../src/lib/site/schema";

// 翻译体检和译文并入两个命令共用的：各种文件在哪、怎么读、命令行参数怎么取，
// 以及数据里有哪些原话、哪些国家。命令都在仓库根目录运行：pnpm tsx apps/site/scripts/<命令>.ts ...

export const siteRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const repoRoot = path.resolve(siteRoot, "..", "..");

export function option(name: string): string {
  const value = optionalOption(name);
  if (value === undefined) throw new Error(`缺少 --${name}，例如 --site example --locale de`);
  return value;
}

export function optionalOption(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  const value = index === -1 ? undefined : process.argv[index + 1];
  return value === undefined || value.startsWith("--") ? undefined : value;
}

export function hasFlag(name: string): boolean {
  return process.argv.includes(`--${name}`);
}

/** 去掉文件开头的字节顺序标记（有些编辑器会加）。 */
function stripBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

export function readJson(file: string): unknown {
  if (!existsSync(file)) throw new Error(`没有这个文件：${file}`);
  try {
    return JSON.parse(stripBom(readFileSync(file, "utf8"))) as unknown;
  } catch (error) {
    throw new Error(`不是合法的 JSON：${file}（${error instanceof Error ? error.message : String(error)}）`, {
      cause: error,
    });
  }
}

/** 读一份文字；文件不存在时当作一句都没翻，返回空的。 */
export function readTreeIfExists(file: string): MessageTree {
  return existsSync(file) ? (readJson(file) as MessageTree) : {};
}

export interface SiteLocaleConfig {
  code: string;
  tag: string;
}

export interface SiteConfigFile {
  defaultLocale: string;
  locales: SiteLocaleConfig[];
}

export function loadSiteConfig(siteId: string): SiteConfigFile {
  return readJson(path.join(repoRoot, "sites", siteId, "site.json")) as SiteConfigFile;
}

/** 这种语言的语言标签：站点配置里有就用它，没有时用 --tag，再没有就用语言代码本身（模板界面文字不要求站点开了这种语言）。 */
export function localeTag(config: SiteConfigFile, locale: string): string {
  return config.locales.find((item) => item.code === locale)?.tag ?? optionalOption("tag") ?? locale;
}

export const templateFile = (locale: string): string => path.join(siteRoot, "src", "locales", `${locale}.json`);
export const siteFile = (siteId: string, locale: string): string =>
  path.join(repoRoot, "sites", siteId, "locales", `${locale}.json`);

/** 来源记录（每句译文是照哪句原文翻的）放在译文文件旁边的 translated-from 文件夹里，文件名和译文一样。 */
export const templateLedgerFile = (locale: string): string =>
  path.join(siteRoot, "src", "locales", "translated-from", `${locale}.json`);
export const siteLedgerFile = (siteId: string, locale: string): string =>
  path.join(repoRoot, "sites", siteId, "locales", "translated-from", `${locale}.json`);

export interface ExportedData {
  phrases: readonly ValuePhrase[];
  /** 品牌所在国家的代码，去掉重复。 */
  countryCodes: readonly string[];
}

/**
 * 读导出给网站的数据（pnpm wiki export 写的），列出数据里的原话和国家。
 * 导出的不是这个站、或者还没导出过，返回没法查的原因，由调用方告诉用户。
 */
export function loadExportedData(siteId: string): ExportedData | { reason: string } {
  const dataDirectory = path.join(siteRoot, "src", "data");
  const bundleFile = path.join(dataDirectory, "site.json");
  const catalogFile = path.join(dataDirectory, "catalog.json");
  if (!existsSync(bundleFile) || !existsSync(catalogFile)) {
    return { reason: `还没有导出网站数据（先运行 pnpm wiki export --site ${siteId}）` };
  }
  const bundle = siteBundleSchema.parse(readJson(bundleFile));
  if (bundle.site.id !== siteId) {
    return { reason: `导出的是「${bundle.site.id}」站的数据（先运行 pnpm wiki export --site ${siteId}）` };
  }
  const catalog = catalogSchema.parse(readJson(catalogFile));
  const parameters = new Map(bundle.parameters.map((parameter) => [parameter.key, parameter]));
  const isPhraseParameter = (key: string): boolean => {
    const parameter = parameters.get(key);
    if (parameter?.type !== "text") return false;
    return isPhraseDisplay(bundle.display.parameters[key]?.display ?? defaultTextDisplay(parameter.format));
  };
  return {
    phrases: collectValuePhrases(catalog.products, isPhraseParameter),
    countryCodes: [...new Set(catalog.brands.flatMap((brand) => (brand.country === null ? [] : [brand.country])))],
  };
}
