import { describe, expect, it } from "vitest";
import { createSiteModel } from "@/lib/site/model";
import { testI18n, testSpec } from "@/lib/site/test-site";
import { brandsOf } from "./brands";
import {
  countriesOf,
  countriesWithPages,
  countryCodesWithPages,
  countryHref,
  countryInSentence,
  countryName,
  countryShelves,
  countrySlug,
} from "./countries";
import { makeProduct } from "./test-fixtures";
import type { BrandRecord } from "./types";

const record = (name: string, country: string | null): BrandRecord => ({
  name,
  website: null,
  country,
  logo: null,
  icon: null,
});
const product = (slug: string, brand: string, availability: "available" | "discontinued" = "available") =>
  makeProduct({ slug, brand, availability, officialUrl: `https://${brand.toLowerCase()}.example/${slug}` });

const products = [
  product("mignon", "Eureka"),
  product("libra", "Eureka"),
  product("zero", "Eureka", "discontinued"),
  product("f64", "Fiorenzato"),
  product("c40", "Comandante"),
  product("c60", "Comandante"),
  product("x54", "Mahlkonig"),
  product("encore", "Baratza"),
  product("ode", "Fellow"),
];
const records = [
  record("Eureka", "IT"),
  record("Fiorenzato", "IT"),
  record("Comandante", "DE"),
  record("Mahlkonig", "DE"),
  record("Baratza", "US"),
  record("Fellow", null),
];
const brands = brandsOf(products, records);
const en = testI18n();
const de = testI18n("de");

describe("country names and links", () => {
  it("turns a two-letter code into a name in each language and one shared readable link", () => {
    expect(countryName(en, "IT")).toBe("Italy");
    expect(countryName(de, "IT")).toBe("Italien");
    expect(countrySlug(en.site, "US")).toBe("united-states");
    expect(countryHref(en, "GB")).toBe("/countries/united-kingdom/");
    expect(countryHref(de, "GB")).toBe("/de/countries/united-kingdom/");
    expect(countryInSentence(en, "US")).toBe("the United States");
    expect(countryInSentence(en, "IT")).toBe("Italy");
  });

  it("falls back to the country code when the default language writes country names without Latin letters", () => {
    const zhSite = createSiteModel({
      ...testSpec,
      site: {
        ...testSpec.site,
        defaultLocale: "zh",
        locales: [{ code: "zh", tag: "zh-CN", label: "简体中文", units: "metric" }],
      },
    });
    expect(countrySlug(zhSite, "JP")).toBe("jp");
    expect(countrySlug(zhSite, "US")).toBe("us");
  });

  it("lets a language rewrite the system's name for a country, and only that country", () => {
    const rewritten = testI18n("de", { countryNames: { IT: "Bella Italia" } });
    expect(countryName(rewritten, "IT")).toBe("Bella Italia");
    expect(countryName(rewritten, "DE")).toBe("Deutschland");
    // 没有改写的语言和国家照旧用系统自带的名字。
    expect(countryName(de, "IT")).toBe("Italien");
    expect(countryName(en, "IT")).toBe("Italy");
  });
});

describe("countriesOf", () => {
  it("groups brands by country, counts products on sale and puts bigger countries first", () => {
    const countries = countriesOf(en, brands);
    expect(countries.map((c) => [c.code, c.brands.map((b) => b.name), c.products.map((p) => p.slug)])).toEqual([
      ["DE", ["Comandante", "Mahlkonig"], ["c40", "c60", "x54"]],
      ["IT", ["Eureka", "Fiorenzato"], ["mignon", "libra", "f64"]],
      ["US", ["Baratza"], ["encore"]],
    ]);
  });

  it("gives a page only to countries with at least three products on sale", () => {
    expect(countriesWithPages(en, brands).map((c) => c.slug)).toEqual(["germany", "italy"]);
    expect([...countryCodesWithPages(brands)].sort()).toEqual(["DE", "IT"]);
  });
});

describe("countryShelves", () => {
  it("lists brands by products on sale and shows one product per brand first", () => {
    const italy = countryShelves(en, brands).find((c) => c.code === "IT");
    expect(italy).toEqual({
      code: "IT",
      name: "Italy",
      href: "/countries/italy/",
      count: 3,
      brands: ["Eureka", "Fiorenzato"],
      showcase: ["mignon", "f64", "libra"],
    });
  });
});
