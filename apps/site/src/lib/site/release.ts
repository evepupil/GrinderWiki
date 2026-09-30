import type { SiteBundle } from "./schema";

// 发布构建和本机构建的区别：发布命令构建时设 WIKI_RELEASE=1，这时只带已经上线的语言（功能 13.2：
// 英语先上线，收录得差不多了再放出其他语言）；本机预览和平时的构建带站点包里的全部语言。

/** 这次是不是发布构建。next.config.ts 读同一个环境变量，两边说法一致。 */
export function isReleaseBuild(env: Readonly<Record<string, string | undefined>> = process.env): boolean {
  return env["WIKI_RELEASE"] === "1";
}

/** 发布构建用的站点包：去掉 published: false 的语言和它们的文字。默认语言不能不上线，站点配置检查时已经拦住。 */
export function publishedOnly(bundle: SiteBundle): SiteBundle {
  const locales = bundle.site.locales.filter((locale) => locale.published !== false);
  const codes = new Set(locales.map((locale) => locale.code));
  return {
    ...bundle,
    site: { ...bundle.site, locales },
    messages: Object.fromEntries(Object.entries(bundle.messages).filter(([code]) => codes.has(code))),
  };
}
