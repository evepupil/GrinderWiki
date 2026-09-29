import { booleanValue, enumValue, numericSpan } from "./specs";
import type { NumericRange, Product } from "./types";

// 筛选条件的含义、命中数和网址写法都在这里，界面只负责展示和收集操作（功能 7.2～7.10、7.15）。

export interface FilterState {
  brands: string[];
  /** 品牌所在国家，两位国家代码。 */
  countries: string[];
  /** 磨豆机类型：electric / manual；null 表示不限。 */
  type: string | null;
  /** 磨盘形状：flat / conical。 */
  shape: string | null;
  /** 调节方式：stepped / stepless。 */
  adjustment: string | null;
  /** 磨盘直径，毫米。 */
  burr: NumericRange | null;
  /** 重量，克。 */
  weight: NumericRange | null;
  /** 只看带称重的。 */
  scale: boolean;
  /** 默认只看在售；打开后包含停产和在售状态未确认的（功能 7.7）。 */
  includeUnavailable: boolean;
}

export type FilterKey = keyof FilterState;
export type OptionFacet = "brands" | "countries" | "type" | "shape" | "adjustment";

export const EMPTY_FILTERS: FilterState = {
  brands: [],
  countries: [],
  type: null,
  shape: null,
  adjustment: null,
  burr: null,
  weight: null,
  scale: false,
  includeUnavailable: false,
};

export const OPTION_VALUES = {
  type: ["electric", "manual"],
  shape: ["flat", "conical"],
  adjustment: ["stepped", "stepless"],
} as const;

const SPEC_KEY_OF: Record<Exclude<OptionFacet, "brands" | "countries">, string> = {
  type: "grinder_type",
  shape: "burr_shape",
  adjustment: "adjustment",
};

function overlaps(span: NumericRange | undefined, range: NumericRange): boolean {
  // 缺少这项参数的产品在数值筛选里不算命中，也不猜值。
  return span !== undefined && span.min <= range.max && span.max >= range.min;
}

/** 判断一款产品是否满足全部条件；ignore 用来算某一组选项自己的命中数。 */
export function matchesFilters(product: Product, filters: FilterState, ignore?: FilterKey): boolean {
  if (ignore !== "includeUnavailable" && !filters.includeUnavailable && product.availability !== "available")
    return false;
  if (ignore !== "brands" && filters.brands.length > 0 && !filters.brands.includes(product.brand)) return false;
  if (
    ignore !== "countries" &&
    filters.countries.length > 0 &&
    (product.brandCountry === null || !filters.countries.includes(product.brandCountry))
  )
    return false;
  for (const facet of ["type", "shape", "adjustment"] as const) {
    const wanted = filters[facet];
    if (ignore !== facet && wanted !== null && enumValue(product, SPEC_KEY_OF[facet]) !== wanted) return false;
  }
  if (ignore !== "burr" && filters.burr !== null && !overlaps(numericSpan(product, "burr_diameter"), filters.burr))
    return false;
  if (ignore !== "weight" && filters.weight !== null && !overlaps(numericSpan(product, "weight"), filters.weight))
    return false;
  if (ignore !== "scale" && filters.scale && booleanValue(product, "scale_dosing") !== true) return false;
  return true;
}

function optionOf(product: Product, facet: OptionFacet): string | undefined {
  if (facet === "brands") return product.brand;
  if (facet === "countries") return product.brandCountry ?? undefined;
  return enumValue(product, SPEC_KEY_OF[facet]);
}

/** 每个选项「选了还剩几款」：按其他条件筛完，再看这一项取该值的有几款（功能 7.9）。 */
export function countOptions(
  products: readonly Product[],
  filters: FilterState,
  facet: OptionFacet,
  options: readonly string[],
): Map<string, number> {
  const counts = new Map<string, number>(options.map((option) => [option, 0]));
  for (const product of products) {
    if (!matchesFilters(product, filters, facet)) continue;
    const value = optionOf(product, facet);
    if (value !== undefined && counts.has(value)) counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return counts;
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
    [filters.type, filters.shape, filters.adjustment, filters.burr, filters.weight].filter((v) => v !== null).length +
    (filters.scale ? 1 : 0) +
    (filters.includeUnavailable ? 1 : 0)
  );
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

function pick<T extends string>(value: string | null, allowed: readonly T[]): T | null {
  return allowed.find((option) => option === value) ?? null;
}

export function parseFilters(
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
  return {
    brands: [...new Set(brands)],
    countries: [...new Set(countries)],
    type: pick(params.get("type"), OPTION_VALUES.type),
    shape: pick(params.get("shape"), OPTION_VALUES.shape),
    adjustment: pick(params.get("adjustment"), OPTION_VALUES.adjustment),
    burr: parseRange(params.get("burr")),
    weight: parseRange(params.get("weight")),
    scale: params.get("scale") === "1",
    includeUnavailable: params.get("availability") === "all",
  };
}

const round = (value: number) => String(Math.round(value));

export function writeFilters(filters: FilterState, params: URLSearchParams): void {
  const set = (key: string, value: string | null) => (value === null ? params.delete(key) : params.set(key, value));
  set("brand", filters.brands.length > 0 ? filters.brands.join(",") : null);
  set("country", filters.countries.length > 0 ? filters.countries.join(",") : null);
  set("type", filters.type);
  set("shape", filters.shape);
  set("adjustment", filters.adjustment);
  set("burr", filters.burr && `${round(filters.burr.min)}-${round(filters.burr.max)}`);
  set("weight", filters.weight && `${round(filters.weight.min)}-${round(filters.weight.max)}`);
  set("scale", filters.scale ? "1" : null);
  set("availability", filters.includeUnavailable ? "all" : null);
}
