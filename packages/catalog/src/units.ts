import type { NumericRange, Unit } from "./types.js";

// 原文单位换算成品类定义里的规范单位。苦工照抄页面上的数字和单位，换算只在这里做，
// 避免 AI 自己把磅换成克时算错。

type CanonicalUnit = Exclude<Unit, null>;

interface Conversion {
  readonly to: CanonicalUnit;
  readonly factor: number;
}

const CONVERSIONS: Readonly<Record<string, Conversion>> = {
  mm: { to: "mm", factor: 1 },
  cm: { to: "mm", factor: 10 },
  in: { to: "mm", factor: 25.4 },
  g: { to: "g", factor: 1 },
  kg: { to: "g", factor: 1000 },
  lb: { to: "g", factor: 453.59237 },
  oz: { to: "g", factor: 28.349523125 },
  w: { to: "W", factor: 1 },
  rpm: { to: "rpm", factor: 1 },
  "g/s": { to: "g/s", factor: 1 },
  v: { to: "V", factor: 1 },
  hz: { to: "Hz", factor: 1 },
  usd: { to: "USD", factor: 1 },
  year: { to: "year", factor: 1 },
  // 保修期限：写月的换成年，保留一位小数（24 个月 = 2 年）
  month: { to: "year", factor: 1 / 12 },
  count: { to: "count", factor: 1 },
};

/** 常见的其他写法，统一成上表的写法。 */
const ALIASES: Readonly<Record<string, string>> = {
  lbs: "lb",
  pound: "lb",
  pounds: "lb",
  ounce: "oz",
  ounces: "oz",
  inch: "in",
  inches: "in",
  gram: "g",
  grams: "g",
  kilogram: "kg",
  kilograms: "kg",
  watt: "w",
  watts: "w",
  "r/min": "rpm",
  "u/min": "rpm",
  "1/min": "rpm",
  volt: "v",
  volts: "v",
  vac: "v",
  hertz: "hz",
  $: "usd",
  us$: "usd",
  years: "year",
  yr: "year",
  yrs: "year",
  months: "month",
};

function canonicalSpelling(unit: string): string {
  const lower = unit.trim().toLowerCase();
  return ALIASES[lower] ?? lower;
}

/** 某个规范单位可以用哪些原文单位填，给出错提示用。 */
export function acceptedUnits(target: CanonicalUnit): string[] {
  return Object.entries(CONVERSIONS)
    .filter(([, conversion]) => conversion.to === target)
    .map(([unit, conversion]) => (unit === conversion.to.toLowerCase() ? conversion.to : unit));
}

export type ConversionResult<T> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly message: string };

/** 换算后保留一位小数，去掉浮点尾数；原本就是规范单位的不动。 */
function scale(value: number, factor: number): number {
  return factor === 1 ? value : Math.round(value * factor * 10) / 10;
}

export function convertValue(
  value: number | NumericRange,
  fromUnit: string,
  target: CanonicalUnit,
): ConversionResult<number | NumericRange> {
  const conversion = CONVERSIONS[canonicalSpelling(fromUnit)];
  if (conversion?.to !== target) {
    return {
      ok: false,
      message: `单位「${fromUnit}」不能换算成 ${target}，只能填 ${acceptedUnits(target).join("、")}`,
    };
  }
  if (typeof value === "number") return { ok: true, value: scale(value, conversion.factor) };
  return { ok: true, value: { min: scale(value.min, conversion.factor), max: scale(value.max, conversion.factor) } };
}
