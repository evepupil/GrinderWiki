import type { NumericRange, Unit } from "./types.js";

// 原文单位换算成品类定义里的规范单位。苦工照抄页面上的数字和单位，换算只在这里做，
// 避免 AI 自己把磅换成克时算错。

type CanonicalUnit = Exclude<Unit, null>;

interface Conversion {
  readonly to: CanonicalUnit;
  readonly factor: number;
}

const CONVERSIONS: Readonly<Record<string, readonly Conversion[]>> = {
  mm: [{ to: "mm", factor: 1 }],
  cm: [{ to: "mm", factor: 10 }],
  in: [{ to: "mm", factor: 25.4 }],
  g: [{ to: "g", factor: 1 }],
  kg: [{ to: "g", factor: 1000 }],
  lb: [{ to: "g", factor: 453.59237 }],
  oz: [{ to: "g", factor: 28.349523125 }],
  w: [{ to: "W", factor: 1 }],
  rpm: [{ to: "rpm", factor: 1 }],
  "g/s": [{ to: "g/s", factor: 1 }],
  v: [{ to: "V", factor: 1 }],
  hz: [{ to: "Hz", factor: 1 }],
  usd: [{ to: "USD", factor: 1 }],
  jpy: [{ to: "JPY", factor: 1 }],
  // 「year」有两种用法：上市年份（日历年，规范单位 year）和保修期限（时长，规范单位 month，1 年 = 12 个月）。
  year: [
    { to: "year", factor: 1 },
    { to: "month", factor: 12 },
  ],
  month: [{ to: "month", factor: 1 }],
  count: [{ to: "count", factor: 1 }],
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
  // 「¥」「￥」人民币也用，不认；日元写 JPY、円 或 yen。
  円: "jpy",
  yen: "jpy",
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
    .filter(([, conversions]) => conversions.some((conversion) => conversion.to === target))
    .map(([unit]) => (unit === target.toLowerCase() ? target : unit));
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
  const conversion = CONVERSIONS[canonicalSpelling(fromUnit)]?.find((candidate) => candidate.to === target);
  if (conversion === undefined) {
    return {
      ok: false,
      message: `单位「${fromUnit}」不能换算成 ${target}，只能填 ${acceptedUnits(target).join("、")}`,
    };
  }
  if (typeof value === "number") return { ok: true, value: scale(value, conversion.factor) };
  return { ok: true, value: { min: scale(value.min, conversion.factor), max: scale(value.max, conversion.factor) } };
}
