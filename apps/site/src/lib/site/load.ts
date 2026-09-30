import { readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { SITE_ICON_NAMES } from "@/components/site/site-icon";
import { clientMessages, lookupText, mergeMessages } from "@/lib/i18n/messages";
import { defaultLocaleOf, localeByCode } from "@/lib/i18n/paths";
import { checkTranslation } from "@/lib/i18n/translation-check";
import { createI18n, type I18n } from "@/lib/i18n/translator";
import { createSiteModel, type SiteModel, type SiteSpec } from "./model";
import { isReleaseBuild, publishedOnly } from "./release";
import { missingMessages } from "./required-messages";
import { messageTreeSchema, siteBundleSchema, type MessageTree, type SiteBundle, type SiteLocale } from "./schema";
import { slugify } from "./slug";

// 构建时读站点包（导出命令写的 src/data/site.json）和模板自带的界面文字（src/locales），
// 检查一遍再交给页面。只在服务端用；浏览器端拿到的是 clientSiteProps 整理好的那一份。

const ROOT = process.cwd();
const DATA_DIRECTORY = path.join(ROOT, "src", "data");
const TEMPLATE_LOCALES = path.join(ROOT, "src", "locales");
/** 模板文字的原文语言，其他语言缺的界面文字退回到它。 */
const TEMPLATE_SOURCE_LOCALE = "en";

export function readDataJson(file: string): unknown {
  const full = path.join(DATA_DIRECTORY, file);
  let text: string;
  try {
    text = readFileSync(full, "utf8");
  } catch (error) {
    throw new Error(`读不到 ${full}：先运行 pnpm wiki export --site <站点> 导出网站数据`, { cause: error });
  }
  return JSON.parse(text) as unknown;
}

function readTemplateMessages(code: string): MessageTree {
  const full = path.join(TEMPLATE_LOCALES, `${code}.json`);
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(full, "utf8")) as unknown;
  } catch (error) {
    throw new Error(`模板缺少「${code}」的界面文字：${full}`, { cause: error });
  }
  const parsed = messageTreeSchema.safeParse(raw);
  if (!parsed.success) throw new Error(`${full} 格式不对：\n${z.prettifyError(parsed.error)}`);
  return parsed.data;
}

interface LoadedSite {
  bundle: SiteBundle;
  model: SiteModel;
  /** 每种语言合并好的全部文字：模板原文 < 模板默认语言 < 站点默认语言 < 模板本语言 < 站点本语言。 */
  messages: ReadonlyMap<string, MessageTree>;
}

let loaded: LoadedSite | undefined;
const i18nByLocale = new Map<string, I18n>();

function iconProblems(bundle: SiteBundle): string[] {
  const display = bundle.display;
  const icons = [
    ...display.scenes.map((scene) => scene.icon),
    ...display.filters.flatMap((filter) => ("icon" in filter && filter.icon !== undefined ? [filter.icon] : [])),
    ...display.highlights.flatMap((item) => {
      if (item.kind === "option") return Object.values(item.icons);
      if (item.kind === "value") return [item.icon, ...Object.values(item.iconBy?.icons ?? {})];
      return [item.icon];
    }),
  ];
  return [...new Set(icons)]
    .filter((name) => !SITE_ICON_NAMES.has(name))
    .map((name) => `图标「${name}」不在模板的图标表里`);
}

/** 其他语言的译文逐句对照原文：句式写坏、变量或标签被翻掉、原文没有的键，都让构建失败。 */
function translationProblems(bundle: SiteBundle): string[] {
  const config = bundle.site;
  const templateSource = readTemplateMessages(TEMPLATE_SOURCE_LOCALE);
  const siteSource = bundle.messages[config.defaultLocale] ?? {};
  // 站点的译文也可以改写模板里的句子（例如某种语言的语法需要），这些句子照样检查句式和变量。
  const siteKnown = mergeMessages(templateSource, siteSource);
  return config.locales.flatMap((locale) => {
    const template =
      locale.code === TEMPLATE_SOURCE_LOCALE
        ? []
        : checkTranslation(templateSource, readTemplateMessages(locale.code), locale.tag).problems.map(
            (problem) => `模板文字（${locale.code}）${problem}`,
          );
    const translated = bundle.messages[locale.code];
    const site =
      locale.code === config.defaultLocale || translated === undefined
        ? []
        : checkTranslation(siteSource, translated, locale.tag, siteKnown).problems.map(
            (problem) => `站点文字（${locale.code}）${problem}`,
          );
    return [...template, ...site];
  });
}

function load(): LoadedSite {
  if (loaded) return loaded;
  const parsed = siteBundleSchema.safeParse(readDataJson("site.json"));
  if (!parsed.success) throw new Error(`站点包 src/data/site.json 格式不对：\n${z.prettifyError(parsed.error)}`);
  // 发布构建只带已经上线的语言，页面、语言切换、hreflang、站点地图跟着一起变。
  const bundle = isReleaseBuild() ? publishedOnly(parsed.data) : parsed.data;
  const config = bundle.site;
  const defaultCode = config.defaultLocale;
  const base = mergeMessages(
    readTemplateMessages(TEMPLATE_SOURCE_LOCALE),
    defaultCode === TEMPLATE_SOURCE_LOCALE ? undefined : readTemplateMessages(defaultCode),
    bundle.messages[defaultCode],
  );
  const messages = new Map<string, MessageTree>(
    config.locales.map((locale) => [
      locale.code,
      locale.code === defaultCode
        ? base
        : mergeMessages(base, readTemplateMessages(locale.code), bundle.messages[locale.code]),
    ]),
  );

  // 术语页网址按默认语言的术语名取，各语言共用，切换语言时只换前缀。
  const termSlugs: Record<string, string> = {};
  for (const parameter of bundle.parameters) {
    const name =
      lookupText(base, ["params", parameter.key, "term"]) ?? lookupText(base, ["params", parameter.key, "name"]);
    termSlugs[parameter.key] = slugify(name ?? "") || parameter.key.replace(/_/g, "-");
  }
  const spec: SiteSpec = {
    site: config,
    parameters: bundle.parameters,
    display: bundle.display,
    icons: bundle.icons,
    termSlugs,
  };
  const model = createSiteModel(spec);

  const problems = [
    ...iconProblems(bundle),
    ...translationProblems(bundle),
    ...missingMessages(model, (key) => lookupText(base, key) !== undefined).map(
      (key) => `默认语言（${defaultCode}）缺少文字「${key}」`,
    ),
  ];
  if (problems.length > 0) throw new Error(`站点包有问题：\n- ${problems.join("\n- ")}`);

  loaded = { bundle, model, messages };
  return loaded;
}

export function loadBundle(): SiteBundle {
  return load().bundle;
}

export function loadSiteModel(): SiteModel {
  return load().model;
}

export function siteLocales(): readonly SiteLocale[] {
  return load().model.config.locales;
}

/** 带网址前缀的语言（默认语言以外的），生成 /de/… 这些页面用。 */
export function prefixedLocaleCodes(): string[] {
  const config = load().model.config;
  return config.locales.filter((locale) => locale.code !== config.defaultLocale).map((locale) => locale.code);
}

/** 某种语言的文字和格式；不传语言时是默认语言。 */
export function getI18n(code?: string): I18n {
  const { model, messages } = load();
  const locale = code === undefined ? defaultLocaleOf(model.config) : localeByCode(model.config, code);
  const cached = i18nByLocale.get(locale.code);
  if (cached) return cached;
  const i18n = createI18n({ site: model, locale, messages: messages.get(locale.code) ?? {} });
  i18nByLocale.set(locale.code, i18n);
  return i18n;
}

/** 送进浏览器的那一份：站点配置、展示配置，和这种语言界面上用得到的文字。 */
export interface ClientSiteProps {
  spec: SiteSpec;
  locale: string;
  messages: MessageTree;
}

export function clientSiteProps(code: string): ClientSiteProps {
  const { model, messages } = load();
  return { spec: model.spec, locale: code, messages: clientMessages(messages.get(code) ?? {}) };
}
