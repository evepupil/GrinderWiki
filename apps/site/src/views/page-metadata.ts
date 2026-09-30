import type { Metadata } from "next";
import { languageAlternates } from "@/lib/i18n/paths";
import type { I18n } from "@/lib/i18n/translator";

/**
 * 每个页面给搜索引擎的标题、摘要和网址（功能 12.6）：canonical 指向这种语言自己的网址，
 * 开了几种语言时再写上各语言版本的网址（hreflang，功能 13.6）。path 是不带语言前缀的网址。
 */
export function pageMetadata(
  i18n: I18n,
  { title, description, path }: { title?: string; description: string; path: string },
): Metadata {
  const languages = languageAlternates(i18n.site.config, path);
  return {
    ...(title === undefined ? {} : { title }),
    description,
    alternates: { canonical: i18n.path(path), ...(languages ? { languages } : {}) },
  };
}
