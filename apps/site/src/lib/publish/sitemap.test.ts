import { describe, expect, it } from "vitest";
import { testSite } from "@/lib/site/test-site";
import { robotsTxt } from "./robots";
import type { SitePage } from "./site-pages";
import { sitemapEntries, sitemapXml } from "./sitemap";

const ORIGIN = "https://example.com";
const pages: SitePage[] = [
  { path: "/", kind: "home", lastModified: "2026-09-29" },
  { path: "/specs/a-b/", kind: "product", lastModified: null },
];

describe("sitemap", () => {
  it("lists every page in every language with full addresses and all language versions", () => {
    const entries = sitemapEntries(pages, testSite.config, ORIGIN);
    expect(entries.map((entry) => entry.loc)).toEqual([
      `${ORIGIN}/`,
      `${ORIGIN}/de/`,
      `${ORIGIN}/specs/a-b/`,
      `${ORIGIN}/de/specs/a-b/`,
    ]);
    expect(entries[2]?.alternates).toEqual([
      { hreflang: "en", href: `${ORIGIN}/specs/a-b/` },
      { hreflang: "de", href: `${ORIGIN}/de/specs/a-b/` },
      { hreflang: "x-default", href: `${ORIGIN}/specs/a-b/` },
    ]);
  });

  it("leaves out language versions when only one language is on", () => {
    const english = { ...testSite.config, locales: testSite.config.locales.slice(0, 1) };
    const xml = sitemapXml(sitemapEntries(pages, english, ORIGIN));
    expect(xml).not.toContain("xhtml");
    expect(xml).toContain(`<loc>${ORIGIN}/specs/a-b/</loc>`);
  });

  it("writes the last checked date only when there is one, and escapes addresses", () => {
    const xml = sitemapXml([{ loc: `${ORIGIN}/?a=1&b=2`, lastModified: "2026-09-29", alternates: [] }]);
    expect(xml).toContain("<loc>https://example.com/?a=1&amp;b=2</loc>");
    expect(xml).toContain("<lastmod>2026-09-29</lastmod>");
    expect(sitemapXml(sitemapEntries(pages.slice(1), testSite.config, ORIGIN))).not.toContain("<lastmod>");
  });
});

describe("robots.txt", () => {
  it("lets every crawler in and points to the sitemap once there is an official origin", () => {
    const robots = robotsTxt({ ...testSite.config, origin: ORIGIN });
    expect(robots).toContain("User-agent: *\n");
    expect(robots).toContain("Allow: /\n");
    expect(robots).toContain(`Sitemap: ${ORIGIN}/sitemap.xml`);
    expect(robotsTxt({ ...testSite.config, origin: null })).not.toContain("Sitemap");
  });

  it("keeps crawlers off the compare pages in every language, ahead of the allow-all rule", () => {
    expect(robotsTxt(testSite.config)).toContain(
      "User-agent: *\nDisallow: /compare/\nDisallow: /de/compare/\nAllow: /\n",
    );
  });
});
