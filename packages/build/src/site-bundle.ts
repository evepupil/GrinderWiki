import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import type { CategoryDefinition, SiteConfig } from "@wiki-forge/catalog";

// 站点包：网站用到的这个站自己的全部东西，一次写成一个文件交给网站（apps/site/src/data/site.json）。
// 里面有站点配置、参数定义、展示配置（display.json）、各语言文字（locales/*.json）和站标（brand/*.svg）。
// 展示配置和文字的细节由网站构建时检查（apps/site/src/lib/site/schema.ts），这里只负责收齐、原样放进去。

export const SITE_BUNDLE_FORMAT = 1;

export interface SiteBundleInput {
  readonly site: SiteConfig;
  readonly category: CategoryDefinition;
  /** display.json 的内容。 */
  readonly display: unknown;
  /** 各语言文字：语言代码 → locales/<语言>.json 的内容。 */
  readonly messages: Readonly<Record<string, unknown>>;
  /** 站标（brand/mark.svg）和卡片数值前的小图标（brand/headline.svg，可以没有），SVG 原文。 */
  readonly icons: { readonly mark: string; readonly headline: string | null };
}

/** 参数定义里网站用得到的部分：类型、存储单位、可选值、格式要求。 */
export interface SiteBundleParameter {
  readonly key: string;
  readonly type: CategoryDefinition["parameters"][number]["type"];
  readonly unit: string | null;
  readonly options: readonly string[];
  readonly format?: "url" | "country";
}

/** 写给网站的站点包文件。 */
export interface SiteBundleFile {
  readonly formatVersion: typeof SITE_BUNDLE_FORMAT;
  readonly site: SiteConfig;
  readonly parameters: readonly SiteBundleParameter[];
  readonly display: unknown;
  readonly messages: Readonly<Record<string, unknown>>;
  readonly icons: SiteBundleInput["icons"];
}

export interface SiteBundleTarget {
  /** 站点包文件，例如 apps/site/src/data/site.json。 */
  readonly bundleFile: string;
  /** 网站图标文件和内容（brand/icon.svg），写到 apps/site/public/icon.svg。 */
  readonly iconFile: string;
  readonly icon: string;
}

export function buildSiteBundle(input: SiteBundleInput): SiteBundleFile {
  const missing = input.site.locales
    .filter((locale) => locale.code === input.site.defaultLocale && input.messages[locale.code] === undefined)
    .map((locale) => locale.code);
  if (missing.length > 0) throw new Error(`缺少默认语言的文字文件 locales/${missing.join(", ")}.json`);
  const configured = new Set(input.site.locales.map((locale) => locale.code));
  const extra = Object.keys(input.messages).filter((code) => !configured.has(code));
  if (extra.length > 0) throw new Error(`locales 里有 site.json 没开的语言：${extra.join(", ")}`);
  return {
    formatVersion: SITE_BUNDLE_FORMAT,
    site: input.site,
    parameters: input.category.parameters.map((parameter) => ({
      key: parameter.key,
      type: parameter.type,
      unit: parameter.unit,
      options: parameter.options,
      ...(parameter.format === undefined ? {} : { format: parameter.format }),
    })),
    display: input.display,
    messages: input.messages,
    icons: input.icons,
  };
}

export function writeSiteBundle(input: SiteBundleInput, target: SiteBundleTarget): void {
  const bundle = buildSiteBundle(input);
  mkdirSync(dirname(target.bundleFile), { recursive: true });
  writeFileSync(target.bundleFile, `${JSON.stringify(bundle, null, 2)}\n`);
  mkdirSync(dirname(target.iconFile), { recursive: true });
  writeFileSync(target.iconFile, target.icon);
}
