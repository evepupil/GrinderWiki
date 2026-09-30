import { languageAlternates, localizePath } from "@/lib/i18n/paths";
import type { SiteConfig } from "@/lib/site/model";
import type { SitePage } from "./site-pages";

// 站点地图 sitemap.xml（功能 12.4）：每种上线的语言每个页面一条，带最后核对日期；开了几种语言时
// 每条都列出这一页的全部语言版本（hreflang），和网页头里写的一致。网址都是带正式域名的完整网址。

export interface SitemapEntry {
  readonly loc: string;
  readonly lastModified: string | null;
  /** hreflang → 完整网址，含 x-default；只开一种语言时为空。 */
  readonly alternates: readonly { readonly hreflang: string; readonly href: string }[];
}

export function sitemapEntries(pages: readonly SitePage[], config: SiteConfig, origin: string): SitemapEntry[] {
  return pages.flatMap((page) => {
    const languages = languageAlternates(config, page.path);
    const alternates = Object.entries(languages ?? {}).map(([hreflang, href]) => ({
      hreflang,
      href: `${origin}${href}`,
    }));
    return config.locales.map((locale) => ({
      loc: `${origin}${localizePath(config, locale.code, page.path)}`,
      lastModified: page.lastModified,
      alternates,
    }));
  });
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export function sitemapXml(entries: readonly SitemapEntry[]): string {
  const withAlternates = entries.some((entry) => entry.alternates.length > 0);
  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"${
      withAlternates ? ' xmlns:xhtml="http://www.w3.org/1999/xhtml"' : ""
    }>`,
  ];
  for (const entry of entries) {
    lines.push("  <url>", `    <loc>${escapeXml(entry.loc)}</loc>`);
    if (entry.lastModified !== null) lines.push(`    <lastmod>${entry.lastModified}</lastmod>`);
    for (const alternate of entry.alternates) {
      lines.push(
        `    <xhtml:link rel="alternate" hreflang="${escapeXml(alternate.hreflang)}" href="${escapeXml(alternate.href)}"/>`,
      );
    }
    lines.push("  </url>");
  }
  lines.push("</urlset>", "");
  return lines.join("\n");
}
