import type { I18n } from "@/lib/i18n/translator";
import { paramOf, type SiteModel } from "@/lib/site/model";
import type { FilterConfig } from "@/lib/site/schema";
import { optionLabel } from "./display";
import { booleanValue, enumValue, numericSpan } from "./specs";
import type { NumericRange, Product } from "./types";

// 筛选条件的含义、命中数和网址写法都在这里，界面只负责展示和收集操作（功能 7.2～7.10、7.15）。
// 有哪些筛选、各管哪个参数，来自站点包的 display.json；品牌、品牌国家、在售状态是模板自带的。

export interface FilterState {
  brands: readonly string[];
  /** 品牌所在国家，两位国家代码。 */
  countries: readonly string[];
  /** 几选一的筛选：筛选名 → 选中的选项值；没选的不在里面。 */
  choices: Readonly<Record<string, string>>;
  /** 数值区间筛选：筛选名 → 区间（按存储单位，例如毫米、克）。 */
  ranges: Readonly<Record<string, NumericRange>>;
  /** 打开了的功能开关，例如只看带称重的。 */
  features: readonly string[];
  /** 默认只看在售；打开后包含停产和在售状态未确认的（功能 7.7）。 */
  includeUnavailable: boolean;
}

export const EMPTY_FILTERS: FilterState = {
  brands: [],
  countries: [],
  choices: {},
  ranges: {},
  features: [],
  includeUnavailable: false,
};

export type ParamFilter = Extract<FilterConfig, { param: string }>;

/** 模板自带的几组，算命中数时用这些名字跳过自己。 */
export const BRANDS_FACET = "brands";
export const COUNTRIES_FACET = "countries";
export const AVAILABILITY_FACET = "availability";

export function paramFilters(site: SiteModel): ParamFilter[] {
  return site.display.filters.filter((filter): filter is ParamFilter => !("builtin" in filter));
}

export function filterById(site: SiteModel, id: string): ParamFilter | undefined {
  return paramFilters(site).find((filter) => filter.id === id);
}

function overlaps(span: NumericRange | undefined, range: NumericRange): boolean {
  // 缺少这项参数的产品在数值筛选里不算命中，也不猜值。
  return span !== undefined && span.min <= range.max && span.max >= range.min;
}

/** 判断一款产品是否满足全部条件；ignore 用来算某一组自己的命中数（品牌、国家或某个筛选名）。 */
export function matchesFilters(site: SiteModel, product: Product, filters: FilterState, ignore?: string): boolean {
  if (ignore !== AVAILABILITY_FACET && !filters.includeUnavailable && product.availability !== "available")
    return false;
  if (ignore !== BRANDS_FACET && filters.brands.length > 0 && !filters.brands.includes(product.brand)) return false;
  if (
    ignore !== COUNTRIES_FACET &&
    filters.countries.length > 0 &&
    (product.brandCountry === null || !filters.countries.includes(product.brandCountry))
  )
    return false;
  for (const filter of paramFilters(site)) {
    if (filter.id === ignore) continue;
    if (filter.control === "choice") {
      const wanted = filters.choices[filter.id];
      if (wanted !== undefined && enumValue(product, filter.param) !== wanted) return false;
    } else if (filter.control === "range") {
      const range = filters.ranges[filter.id];
      if (range !== undefined && !overlaps(numericSpan(product, filter.param), range)) return false;
    } else if (filters.features.includes(filter.id) && booleanValue(product, filter.param) !== true) {
      return false;
    }
  }
  return true;
}

function optionOf(site: SiteModel, product: Product, facet: string): string | undefined {
  if (facet === BRANDS_FACET) return product.brand;
  if (facet === COUNTRIES_FACET) return product.brandCountry ?? undefined;
  const filter = filterById(site, facet);
  return filter ? enumValue(product, filter.param) : undefined;
}

/** 每个选项「选了还剩几款」：按其他条件筛完，再看这一项取该值的有几款（功能 7.9）。 */
export function countOptions(
  site: SiteModel,
  products: readonly Product[],
  filters: FilterState,
  facet: string,
  options: readonly string[],
): Map<string, number> {
  const counts = new Map<string, number>(options.map((option) => [option, 0]));
  for (const product of products) {
    if (!matchesFilters(site, product, filters, facet)) continue;
    const value = optionOf(site, product, facet);
    if (value !== undefined && counts.has(value)) counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return counts;
}

/** 功能开关「打开后还剩几款」。 */
export function countFeature(site: SiteModel, products: readonly Product[], filters: FilterState, filter: ParamFilter) {
  return products.filter(
    (product) => matchesFilters(site, product, filters, filter.id) && booleanValue(product, filter.param) === true,
  ).length;
}

/** 全部产品在某项数值参数上的最小、最大值，作为滑块两端。 */
export function numericBounds(products: readonly Product[], key: string): NumericRange | null {
  const spans = products.flatMap((product) => numericSpan(product, key) ?? []);
  if (spans.length === 0) return null;
  return { min: Math.min(...spans.map((s) => s.min)), max: Math.max(...spans.map((s) => s.max)) };
}

/** 数值分布小图用：把区间等分成若干格，数每格有几款（按区间中点落格）。 */
export function histogram(products: readonly Product[], key: string, bounds: NumericRange, buckets: number): number[] {
  const counts = Array.from({ length: buckets }, () => 0);
  const width = (bounds.max - bounds.min) / buckets || 1;
  for (const product of products) {
    const span = numericSpan(product, key);
    if (span === undefined) continue;
    const middle = (span.min + span.max) / 2;
    const index = Math.min(buckets - 1, Math.max(0, Math.floor((middle - bounds.min) / width)));
    counts[index] = (counts[index] ?? 0) + 1;
  }
  return counts;
}

/** 顶栏「筛选」按钮上的数字：勾了几项条件。 */
export function activeFilterCount(filters: FilterState): number {
  return (
    filters.brands.length +
    filters.countries.length +
    Object.keys(filters.choices).length +
    Object.keys(filters.ranges).length +
    filters.features.length +
    (filters.includeUnavailable ? 1 : 0)
  );
}

// ——改一项条件，返回新的条件；null 表示去掉这一项——

function without<T>(record: Readonly<Record<string, T>>, key: string): Record<string, T> {
  return Object.fromEntries(Object.entries(record).filter(([name]) => name !== key));
}

export function withChoice(filters: FilterState, id: string, value: string | null): FilterState {
  const rest = without(filters.choices, id);
  return { ...filters, choices: value === null ? rest : { ...rest, [id]: value } };
}

export function withRange(filters: FilterState, id: string, range: NumericRange | null): FilterState {
  const rest = without(filters.ranges, id);
  return { ...filters, ranges: range === null ? rest : { ...rest, [id]: range } };
}

export function withFeature(filters: FilterState, id: string, on: boolean): FilterState {
  const others = filters.features.filter((feature) => feature !== id);
  return { ...filters, features: on ? [...others, id] : others };
}

// ——筛选在界面上的叫法——

/** 筛选面板一节的标题；功能开关用它自己的名字。 */
export function filterTitle(i18n: I18n, filter: ParamFilter): string {
  return i18n.t(["filters", filter.id, filter.control === "feature" ? "label" : "title"]);
}

/** 几选一里某个选项的叫法：筛选自己写了就用筛选的，否则用参数选项的叫法。 */
export function filterOptionLabel(i18n: I18n, filter: ParamFilter, value: string): string {
  return i18n.maybe(["filters", filter.id, "options", value]) ?? optionLabel(i18n, filter.param, value);
}

/** 「不限」那一项的叫法，例如 Any type。 */
export function filterAnyLabel(i18n: I18n, filter: ParamFilter): string {
  return i18n.maybe(["filters", filter.id, "any"]) ?? i18n.t("filterPanel.any");
}

export function filterOptions(site: SiteModel, filter: ParamFilter): readonly string[] {
  return paramOf(site, filter.param).options;
}

// ——网址写法：条件写进网址，刷新和分享都能恢复；只认白名单里的值——

function parseRange(text: string | null): NumericRange | null {
  if (text === null) return null;
  const match = /^(\d+(?:\.\d+)?)-(\d+(?:\.\d+)?)$/.exec(text);
  if (match === null) return null;
  const min = Number(match[1]);
  const max = Number(match[2]);
  return Number.isFinite(min) && Number.isFinite(max) && min <= max ? { min, max } : null;
}

export function parseFilters(
  site: SiteModel,
  params: URLSearchParams,
  knownBrands: readonly string[],
  knownCountries: readonly string[] = [],
): FilterState {
  const brands = (params.get("brand") ?? "")
    .split(",")
    .map((brand) => brand.trim())
    .filter((brand) => knownBrands.includes(brand));
  const countries = (params.get("country") ?? "")
    .split(",")
    .map((code) => code.trim().toUpperCase())
    .filter((code) => knownCountries.includes(code));
  const choices: Record<string, string> = {};
  const ranges: Record<string, NumericRange> = {};
  const features: string[] = [];
  for (const filter of paramFilters(site)) {
    const raw = params.get(filter.id);
    if (filter.control === "choice") {
      const value = filterOptions(site, filter).find((option) => option === raw);
      if (value !== undefined) choices[filter.id] = value;
    } else if (filter.control === "range") {
      const range = parseRange(raw);
      if (range !== null) ranges[filter.id] = range;
    } else if (raw === "1") {
      features.push(filter.id);
    }
  }
  return {
    brands: [...new Set(brands)],
    countries: [...new Set(countries)],
    choices,
    ranges,
    features,
    includeUnavailable: params.get("availability") === "all",
  };
}

const round = (value: number) => String(Math.round(value));

export function writeFilters(site: SiteModel, filters: FilterState, params: URLSearchParams): void {
  const set = (key: string, value: string | null) => (value === null ? params.delete(key) : params.set(key, value));
  set("brand", filters.brands.length > 0 ? filters.brands.join(",") : null);
  set("country", filters.countries.length > 0 ? filters.countries.join(",") : null);
  for (const filter of paramFilters(site)) {
    if (filter.control === "choice") set(filter.id, filters.choices[filter.id] ?? null);
    else if (filter.control === "range") {
      const range = filters.ranges[filter.id];
      set(filter.id, range ? `${round(range.min)}-${round(range.max)}` : null);
    } else set(filter.id, filters.features.includes(filter.id) ? "1" : null);
  }
  set("availability", filters.includeUnavailable ? "all" : null);
}

/** 网址里和筛选有关的全部参数名。 */
export function filterParamNames(site: SiteModel): string[] {
  return ["brand", "country", ...paramFilters(site).map((filter) => filter.id), "availability"];
}
