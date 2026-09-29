import type { BrandInfo } from "./brands";
import type { Product } from "./types";

// 按国家分类（2026-09-29 用户提出：本国用户优先买本国品牌）。国家都是两位国家代码，
// 显示时换成英文国家名；国家页按品牌所在国家归类，产品少于 3 款的国家不单独出页。

/** 一个国家至少这么多款在售产品，才单独出国家页。 */
export const MIN_COUNTRY_PRODUCTS = 3;

const names = new Intl.DisplayNames(["en"], { type: "region" });

/** 国家代码对应的英文国家名，例如 IT → Italy。 */
export function countryName(code: string): string {
  return names.of(code) ?? code;
}

/** 国家页网址片段，例如 US → united-states。 */
export function countrySlug(code: string): string {
  return countryName(code)
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/** 英文里前面要加 the 的国家，例如 the United States、the Netherlands。 */
const WITH_ARTICLE = new Set([
  "AE",
  "BS",
  "CF",
  "DO",
  "FO",
  "GB",
  "GM",
  "KM",
  "KY",
  "MH",
  "MV",
  "NL",
  "PH",
  "SB",
  "SC",
  "US",
  "VA",
]);

/** 放进句子里的国家名：Grinders from the United States、Grinders from Italy。 */
export function countryInSentence(code: string): string {
  return WITH_ARTICLE.has(code) ? "the " + countryName(code) : countryName(code);
}

export function countryHref(code: string): string {
  return `/countries/${countrySlug(code)}/`;
}

export interface CountryInfo {
  code: string;
  name: string;
  slug: string;
  brands: BrandInfo[];
  /** 这些品牌的在售产品。 */
  products: Product[];
}

/** 按品牌所在国家归类；没有国家的品牌不算。在售款数多的国家排前面，一样多按国家名排。 */
export function countriesOf(brands: readonly BrandInfo[]): CountryInfo[] {
  const byCode = new Map<string, BrandInfo[]>();
  for (const brand of brands) {
    if (brand.country === null) continue;
    byCode.set(brand.country, [...(byCode.get(brand.country) ?? []), brand]);
  }
  return [...byCode.entries()]
    .map(([code, list]) => ({
      code,
      name: countryName(code),
      slug: countrySlug(code),
      brands: list,
      products: list.flatMap((brand) => brand.products.filter((product) => product.availability === "available")),
    }))
    .sort((a, b) => b.products.length - a.products.length || a.name.localeCompare(b.name));
}

/** 够数单独出页的国家。 */
export function countriesWithPages(brands: readonly BrandInfo[]): CountryInfo[] {
  return countriesOf(brands).filter((country) => country.products.length >= MIN_COUNTRY_PRODUCTS);
}

/** 首页「按国家看」的一格。只列够数出国家页的国家。 */
export interface CountryShelf {
  code: string;
  name: string;
  href: string;
  /** 在售款数，和国家页默认列出的一致。 */
  count: number;
  /** 有在售产品的品牌，在售款数多的在前。 */
  brands: string[];
  /** 展示图用的产品网址片段，最多三款，尽量每个品牌各出一款。 */
  showcase: string[];
}

export function countryShelves(brands: readonly BrandInfo[]): CountryShelf[] {
  return countriesWithPages(brands).map((country) => {
    const ranked = country.brands
      .map((brand) => ({ name: brand.name, listed: brand.products.filter((p) => p.availability === "available") }))
      .filter((brand) => brand.listed.length > 0)
      .sort((a, b) => b.listed.length - a.listed.length || a.name.localeCompare(b.name));
    const firsts = ranked.map((brand) => brand.listed[0]!);
    const rest = ranked.flatMap((brand) => brand.listed.slice(1));
    return {
      code: country.code,
      name: country.name,
      href: countryHref(country.code),
      count: country.products.length,
      brands: ranked.map((brand) => brand.name),
      showcase: [...firsts, ...rest].slice(0, 3).map((product) => product.slug),
    };
  });
}
