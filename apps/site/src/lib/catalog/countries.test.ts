import { describe, expect, it } from "vitest";
import { brandsOf } from "./brands";
import {
  countriesOf,
  countriesWithPages,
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

describe("country names and links", () => {
  it("turns a two-letter code into an English name and a readable link", () => {
    expect(countryName("IT")).toBe("Italy");
    expect(countrySlug("US")).toBe("united-states");
    expect(countryHref("GB")).toBe("/countries/united-kingdom/");
    expect(countryInSentence("US")).toBe("the United States");
    expect(countryInSentence("IT")).toBe("Italy");
  });
});

describe("countriesOf", () => {
  it("groups brands by country, counts products on sale and puts bigger countries first", () => {
    const countries = countriesOf(brands);
    expect(countries.map((c) => [c.code, c.brands.map((b) => b.name), c.products.map((p) => p.slug)])).toEqual([
      ["DE", ["Comandante", "Mahlkonig"], ["c40", "c60", "x54"]],
      ["IT", ["Eureka", "Fiorenzato"], ["mignon", "libra", "f64"]],
      ["US", ["Baratza"], ["encore"]],
    ]);
  });

  it("gives a page only to countries with at least three grinders on sale", () => {
    expect(countriesWithPages(brands).map((c) => c.slug)).toEqual(["germany", "italy"]);
  });
});

describe("countryShelves", () => {
  it("lists brands by grinders on sale and shows one grinder per brand first", () => {
    const italy = countryShelves(brands).find((c) => c.code === "IT");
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
