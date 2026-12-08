import type { I18n } from "@/lib/i18n/translator";
import { defaultLocaleOf } from "@/lib/i18n/paths";
import type { SiteModel } from "@/lib/site/model";
import { slugify } from "@/lib/site/slug";
import type { BrandInfo } from "./brands";
import type { Product } from "./types";

// 按国家分类（2026-09-29 用户提出：本国用户优先买本国品牌）。国家都是两位国家代码，
// 显示时换成这种语言的国家名；国家页按品牌所在国家归类，产品少于 3 款的国家不单独出页。

/** 一个国家至少这么多款在售产品，才单独出国家页。 */
export const MIN_COUNTRY_PRODUCTS = 3;

const displayNames = new Map<string, Intl.DisplayNames>();

function regionName(tag: string, code: string): string {
  let names = displayNames.get(tag);
  if (names === undefined) {
    names = new Intl.DisplayNames([tag], { type: "region" });
    displayNames.set(tag, names);
  }
  return names.of(code) ?? code;
}

/**
 * 国家代码对应的国家名，例如 IT → Italy（英语）、Italien（德语）。
 * 语言文字的 countryNames 组可以按国家代码改写系统自带的写法（例如中文把台湾写成中国台湾）；
 * 这一组要在浏览器端也能用，筛选面板、首页「按国家看」都在浏览器里取国家名。
 */
export function countryName(i18n: I18n, code: string): string {
  return i18n.maybe(["countryNames", code]) ?? regionName(i18n.locale.tag, code);
}

/**
 * 国家页网址片段，按默认语言的国家名取，各语言共用，例如 US → united-states。
 * 默认语言的国家名没有拉丁字母（例如中文「日本」）时取不出片段，改用小写的国家代码（jp）。
 */
export function countrySlug(site: SiteModel, code: string): string {
  return slugify(regionName(defaultLocaleOf(site.config).tag, code)) || code.toLowerCase();
}

/** 放进句子里的国家名：英语里有的国家要加 the，例如 Grinders from the United States。 */
export function countryInSentence(i18n: I18n, code: string): string {
  return i18n.maybe(["countries", "inSentence", code]) ?? countryName(i18n, code);
}

export function countryHref(i18n: I18n, code: string): string {
  return i18n.path(`/countries/${countrySlug(i18n.site, code)}/`);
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
export function countriesOf(i18n: I18n, brands: readonly BrandInfo[]): CountryInfo[] {
  const byCode = new Map<string, BrandInfo[]>();
  for (const brand of brands) {
    if (brand.country === null) continue;
    byCode.set(brand.country, [...(byCode.get(brand.country) ?? []), brand]);
  }
  return [...byCode.entries()]
    .map(([code, list]) => ({
      code,
      name: countryName(i18n, code),
      slug: countrySlug(i18n.site, code),
      brands: list,
      products: list.flatMap((brand) => brand.products.filter((product) => product.availability === "available")),
    }))
    .sort((a, b) => b.products.length - a.products.length || a.name.localeCompare(b.name, i18n.locale.tag));
}

/** 够数单独出页的国家。 */
export function countriesWithPages(i18n: I18n, brands: readonly BrandInfo[]): CountryInfo[] {
  return countriesOf(i18n, brands).filter((country) => country.products.length >= MIN_COUNTRY_PRODUCTS);
}

/** 够数单独出页的国家代码，和语言无关，判断国家名要不要链到国家页时用。 */
export function countryCodesWithPages(brands: readonly BrandInfo[]): Set<string> {
  const listed = new Map<string, number>();
  for (const brand of brands) {
    if (brand.country === null) continue;
    const count = brand.products.filter((product) => product.availability === "available").length;
    listed.set(brand.country, (listed.get(brand.country) ?? 0) + count);
  }
  return new Set([...listed].filter(([, count]) => count >= MIN_COUNTRY_PRODUCTS).map(([code]) => code));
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

export function countryShelves(i18n: I18n, brands: readonly BrandInfo[]): CountryShelf[] {
  return countriesWithPages(i18n, brands).map((country) => {
    const ranked = country.brands
      .map((brand) => ({ name: brand.name, listed: brand.products.filter((p) => p.availability === "available") }))
      .filter((brand) => brand.listed.length > 0)
      .sort((a, b) => b.listed.length - a.listed.length || a.name.localeCompare(b.name));
    const firsts = ranked.map((brand) => brand.listed[0]!);
    const rest = ranked.flatMap((brand) => brand.listed.slice(1));
    return {
      code: country.code,
      name: country.name,
      href: countryHref(i18n, country.code),
      count: country.products.length,
      brands: ranked.map((brand) => brand.name),
      showcase: [...firsts, ...rest].slice(0, 3).map((product) => product.slug),
    };
  });
}
