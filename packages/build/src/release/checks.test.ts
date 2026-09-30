import { describe, expect, it } from "vitest";
import {
  checkOutputFiles,
  checkOutputPages,
  checkSitemap,
  internalPath,
  resolvesToFile,
  sitemapLocations,
  urlPathOf,
  type ReleaseCheckOptions,
} from "./checks.js";
import type { OutputFile, OutputPage } from "./output-files.js";

const ORIGIN = "https://example.com";
const options: ReleaseCheckOptions = {
  origin: ORIGIN,
  limits: { maxFiles: 10, maxFileBytes: 1000 },
  requiredFiles: ["index.html", "404.html", "_headers"],
};

function page(
  path: string,
  {
    title = `Title of ${path}`,
    canonical,
    body = "",
    image = `${ORIGIN}/share/site.png`,
    head = "",
  }: Partial<Record<"title" | "canonical" | "body" | "image" | "head", string>> = {},
): OutputPage {
  const href = canonical ?? `${ORIGIN}${urlPathOf(path)}`;
  const share = image === "" ? "" : `<meta property="og:image" content="${image}"/>`;
  return {
    path,
    html: `<!DOCTYPE html><html lang="en"><head><title>${title}</title><meta name="description" content="About ${path}"/><link rel="canonical" href="${href}"/>${share}${head}</head><body>${body}</body></html>`,
  };
}

const file = (path: string, bytes = 10): OutputFile => ({ path, bytes });

describe("output files", () => {
  it("pass when the required files are there and within the limits", () => {
    expect(checkOutputFiles([file("index.html"), file("404.html"), file("_headers")], options)).toEqual([]);
  });

  it("stop too many files, oversized files and missing required files", () => {
    const many = Array.from({ length: 11 }, (_, index) => file(`page-${String(index)}.html`));
    const messages = checkOutputFiles([...many, file("big.webp", 2000)], options).map((p) => `${p.path}: ${p.message}`);
    expect(messages.some((message) => message.includes("12 个文件"))).toBe(true);
    expect(messages.some((message) => message.startsWith("big.webp"))).toBe(true);
    expect(messages.filter((message) => message.includes("缺少这个文件"))).toHaveLength(3);
  });

  it("never publish local databases, env files, inboxes or backups", () => {
    const leaked = [
      "catalog.sqlite",
      "data/catalog.sqlite-wal",
      ".env.local",
      "inbox/a.json",
      "backups/x.sqlite3",
      "run.log",
    ];
    const problems = checkOutputFiles(
      [file("index.html"), file("404.html"), file("_headers"), ...leaked.map((p) => file(p))],
      options,
    );
    expect(problems.map((p) => p.path).sort()).toEqual([...leaked].sort());
  });
});

describe("site paths", () => {
  it("map page files to their web address", () => {
    expect(urlPathOf("index.html")).toBe("/");
    expect(urlPathOf("specs/a/index.html")).toBe("/specs/a/");
    expect(urlPathOf("404.html")).toBe("/404.html");
  });

  it("treat own absolute addresses as internal and skip other sites, mail links and hosting paths", () => {
    expect(internalPath(`${ORIGIN}/brands/?x=1#top`, ORIGIN)).toBe("/brands/");
    expect(internalPath(ORIGIN, ORIGIN)).toBe("/");
    expect(internalPath("/compare/?items=a,b", ORIGIN)).toBe("/compare/");
    expect(internalPath("https://other.com/x", ORIGIN)).toBeUndefined();
    expect(internalPath("//cdn.example.net/x.js", ORIGIN)).toBeUndefined();
    expect(internalPath("mailto:hello@example.com", ORIGIN)).toBeUndefined();
    expect(internalPath("/cdn-cgi/l/email-protection", ORIGIN)).toBeUndefined();
  });

  it("find the file behind a link the way the hosting serves it", () => {
    const files = new Set(["index.html", "brands/index.html", "products/a b.webp", "llms.txt"]);
    expect(resolvesToFile("/", files)).toBe(true);
    expect(resolvesToFile("/brands/", files)).toBe(true);
    expect(resolvesToFile("/brands", files)).toBe(true);
    expect(resolvesToFile("/products/a%20b.webp", files)).toBe(true);
    expect(resolvesToFile("/llms.txt", files)).toBe(true);
    expect(resolvesToFile("/rankings/", files)).toBe(false);
  });
});

describe("output pages", () => {
  const files = [
    file("index.html"),
    file("brands/index.html"),
    file("404.html"),
    file("icon.svg"),
    file("share/site.png"),
  ];

  it("pass pages with a language, title, summary, full canonical address and working links", () => {
    const pages = [
      page("index.html", { body: '<a href="/brands/">Brands</a><img src="/icon.svg" alt=""/>' }),
      page("brands/index.html"),
    ];
    expect(checkOutputPages(pages, files, options)).toEqual([]);
  });

  it("need the canonical address to be this page's own full address", () => {
    const relative = checkOutputPages([page("brands/index.html", { canonical: "/brands/" })], files, options);
    const wrong = checkOutputPages([page("brands/index.html", { canonical: `${ORIGIN}/` })], files, options);
    expect(relative.map((p) => p.message).join()).toContain("应该是 https://example.com/brands/");
    expect(wrong).toHaveLength(1);
  });

  it("report a broken link once, with how many pages carry it", () => {
    const body = '<a href="/rankings/">Rankings</a>';
    const problems = checkOutputPages(
      [page("index.html", { body }), page("brands/index.html", { body })],
      files,
      options,
    );
    expect(problems).toHaveLength(1);
    expect(problems[0]?.message).toContain("/rankings/");
    expect(problems[0]?.message).toContain("2 个页面");
  });

  it("flag two pages of one language sharing a title, and skip the 404 page", () => {
    const pages = [
      page("index.html", { title: "Same" }),
      page("brands/index.html", { title: "Same" }),
      page("404.html", { title: "Same" }),
    ];
    const problems = checkOutputPages(pages, files, options);
    expect(problems).toHaveLength(1);
    expect(problems[0]?.message).toContain("同一个标题");
  });

  it("warn about long titles without stopping the release", () => {
    const problems = checkOutputPages([page("index.html", { title: "x".repeat(80) })], files, options);
    expect(problems.map((p) => p.severity)).toEqual(["warning"]);
  });

  it("stop broken structured data", () => {
    const body = '<script type="application/ld+json">{"@type":"Thing"</script>';
    expect(checkOutputPages([page("index.html", { body })], files, options).map((p) => p.message)).toEqual([
      "结构化数据不是合法的 JSON",
    ]);
  });

  it("need a share image on the site's own domain, and the image has to exist", () => {
    const missing = checkOutputPages([page("index.html", { image: "" })], files, options);
    const elsewhere = checkOutputPages([page("index.html", { image: "https://cdn.other.com/x.png" })], files, options);
    const broken = checkOutputPages([page("index.html", { image: `${ORIGIN}/share/nope.png` })], files, options);
    expect(missing.map((p) => p.message)).toEqual(["没有分享预览图（og:image）"]);
    expect(elsewhere).toHaveLength(1);
    expect(broken.map((p) => p.message).join()).toContain("/share/nope.png");
  });
});

describe("sitemap", () => {
  const files = [file("index.html"), file("brands/index.html"), file("compare/index.html"), file("404.html")];
  const noindex = '<meta name="robots" content="noindex, follow"/>';
  const pages = [page("index.html"), page("brands/index.html"), page("compare/index.html", { head: noindex })];
  const xml = (...paths: string[]) => paths.map((path) => `<url><loc>${ORIGIN}${path}</loc></url>`).join("");

  it("reads the addresses in a sitemap", () => {
    expect(sitemapLocations(`<urlset>${xml("/", "/brands/")}</urlset>`)).toEqual([`${ORIGIN}/`, `${ORIGIN}/brands/`]);
  });

  it("passes when every indexable page is listed and every listed address opens", () => {
    expect(checkSitemap(xml("/", "/brands/"), pages, files, ORIGIN)).toEqual([]);
  });

  it("catches a missing sitemap, listed addresses that do not open, and pages left out", () => {
    expect(checkSitemap(undefined, pages, files, ORIGIN).map((p) => p.message)).toEqual(["缺少站点地图"]);
    const problems = checkSitemap(xml("/", "/rankings/"), pages, files, ORIGIN);
    expect(problems.map((p) => p.message)).toEqual([
      `${ORIGIN}/rankings/ 打不开：没有对应的网页`,
      "这一页不在站点地图里",
    ]);
    expect(problems[1]?.path).toBe("brands/index.html");
  });

  it("needs no sitemap before the site has an official origin", () => {
    expect(checkSitemap(undefined, pages, files, null)).toEqual([]);
  });
});
