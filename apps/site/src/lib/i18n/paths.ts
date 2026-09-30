import type { SiteConfig } from "@/lib/site/model";
import type { SiteLocale } from "@/lib/site/schema";

// 各语言的网址（功能 13.1、13.6）：默认语言在根目录，例如 /specs/…；其他语言带前缀，例如 /de/specs/…。

export function defaultLocaleOf(config: SiteConfig): SiteLocale {
  const locale = config.locales.find((item) => item.code === config.defaultLocale);
  if (locale === undefined) throw new Error(`默认语言「${config.defaultLocale}」不在 locales 里`);
  return locale;
}

export function localeByCode(config: SiteConfig, code: string | undefined): SiteLocale {
  if (code === undefined) return defaultLocaleOf(config);
  const locale = config.locales.find((item) => item.code === code);
  if (locale === undefined) throw new Error(`站点没有开「${code}」这种语言`);
  return locale;
}

export function localizePath(config: SiteConfig, code: string, path: string): string {
  return code === config.defaultLocale ? path : `/${code}${path}`;
}

/** 带正式域名的完整网址（结构化数据、分享卡片要用）；还没定域名时只能写路径。 */
export function absoluteUrl(config: Pick<SiteConfig, "origin">, path: string): string {
  return config.origin === null ? path : `${config.origin}${path}`;
}

/** 网址属于哪种语言，以及去掉语言前缀后的部分；语言切换时换前缀用。 */
export function splitLocalePath(config: SiteConfig, pathname: string): { code: string; path: string } {
  for (const locale of config.locales) {
    if (locale.code === config.defaultLocale) continue;
    const prefix = `/${locale.code}`;
    if (pathname === prefix || pathname.startsWith(`${prefix}/`)) {
      return { code: locale.code, path: pathname.slice(prefix.length) || "/" };
    }
  }
  return { code: config.defaultLocale, path: pathname };
}

/**
 * 同一页面各语言版本的网址，写进页头的 hreflang（功能 13.6）；只开一种语言时不写。
 * x-default 指向默认语言，搜索引擎遇到没开的语言时给它。
 */
export function languageAlternates(config: SiteConfig, path: string): Record<string, string> | undefined {
  if (config.locales.length < 2) return undefined;
  const entries = config.locales.map((locale) => [locale.code, localizePath(config, locale.code, path)] as const);
  return Object.fromEntries([...entries, ["x-default", path]]);
}
