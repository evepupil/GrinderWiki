import { describe, expect, it } from "vitest";
import { brandsOf } from "@/lib/catalog/brands";
import { choice, makeProduct, num } from "@/lib/catalog/test-fixtures";
import type { Source } from "@/lib/catalog/types";
import { PRIVACY_UPDATED } from "@/lib/site/privacy";
import { testI18n, testI18nWithSite } from "@/lib/site/test-site";
import { productCheckedAt } from "@/lib/catalog/sources";
import { latestCheckedAt, sitePages } from "./site-pages";

const source = (retrievedAt: string): Source => ({
  url: `https://example.com/${retrievedAt}`,
  title: "Official page",
  retrievedAt,
  kind: "official",
});

const products = ["a", "b", "c", "d"].map((slug, index) =>
  makeProduct({
    slug,
    brand: index < 3 ? "Acme" : "Other",
    availability: slug === "d" ? "discontinued" : "available",
    specs: { grinder_type: choice("electric"), weight: num(1000 + index * 100), burr_diameter: num(40 + index) },
    sources: [source(`2026-09-2${String(index)}`), source("2026-09-01")],
  }),
);

describe("pages for search engines", () => {
  it("date each product by its newest source and each list by its newest product", () => {
    expect(productCheckedAt(products[1]!)).toBe("2026-09-21");
    expect(productCheckedAt(makeProduct({ slug: "none" }))).toBeNull();
    expect(latestCheckedAt(products)).toBe("2026-09-23");
  });

  it("list the home page, every product (discontinued too), brands, rankings and glossary, but not compare", () => {
    const pages = sitePages(testI18n(), products, brandsOf(products));
    const paths = pages.map((page) => page.path);
    expect(paths).toContain("/");
    expect(paths).toContain("/specs/d/");
    expect(paths).toContain("/brands/acme/");
    expect(paths).toContain("/rankings/");
    expect(paths).toContain("/glossary/");
    expect(paths).toContain("/about/");
    expect(paths).toContain("/data/");
    expect(paths.some((path) => path.startsWith("/compare"))).toBe(false);
    expect(new Set(paths).size).toBe(paths.length);
    expect(pages.find((page) => page.path === "/brands/acme/")?.lastModified).toBe("2026-09-22");
  });

  it("list the privacy page dated by its last change, and the contact page only when the site has an email", () => {
    const withoutEmail = sitePages(testI18n(), products, brandsOf(products));
    expect(withoutEmail.find((page) => page.path === "/privacy/")?.lastModified).toBe(PRIVACY_UPDATED);
    expect(withoutEmail.some((page) => page.path === "/contact/")).toBe(false);

    const withEmail = sitePages(testI18nWithSite({ contactEmail: "hello@example.com" }), products, brandsOf(products));
    expect(withEmail.find((page) => page.path === "/contact/")?.kind).toBe("contact");
  });
});
