import type { NumericRange } from "./types";

// 英语站先显示美国习惯单位，括号里给公制（功能 13.7）。
// 磨盘直径在咖啡圈里一律用毫米，美国零售商也这么写，所以不换算。
const GRAMS_PER_POUND = 453.59237;
const GRAMS_PER_OUNCE = 28.349523125;
const MM_PER_INCH = 25.4;

const oneDecimal = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });
const whole = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });

/** 美国习惯单位写法和公制写法各一份，界面决定怎么摆。 */
export interface DualUnit {
  us: string;
  metric: string;
}

function span(range: NumericRange, format: (value: number) => string): string {
  return range.min === range.max ? format(range.min) : `${format(range.min)}–${format(range.max)}`;
}

export function formatWeight(grams: NumericRange): DualUnit {
  const inPounds = grams.max >= GRAMS_PER_POUND;
  const us = inPounds
    ? `${span(grams, (g) => oneDecimal.format(g / GRAMS_PER_POUND))} lb`
    : `${span(grams, (g) => oneDecimal.format(g / GRAMS_PER_OUNCE))} oz`;
  const metric =
    grams.max >= 1000
      ? `${span(grams, (g) => oneDecimal.format(g / 1000))} kg`
      : `${span(grams, (g) => whole.format(g))} g`;
  return { us, metric };
}

export function formatCapacity(grams: NumericRange): DualUnit {
  return {
    us: `${span(grams, (g) => oneDecimal.format(g / GRAMS_PER_OUNCE))} oz`,
    metric: `${span(grams, (g) => whole.format(g))} g`,
  };
}

export function formatLength(mm: NumericRange): DualUnit {
  return {
    us: `${span(mm, (v) => oneDecimal.format(v / MM_PER_INCH))} in`,
    metric: `${span(mm, (v) => whole.format(v))} mm`,
  };
}

export function formatBurr(mm: NumericRange): string {
  return `${span(mm, (v) => whole.format(v))} mm`;
}

/** 把磅换回克，筛选面板里按磅拖动时用。 */
export function poundsToGrams(pounds: number): number {
  return pounds * GRAMS_PER_POUND;
}

export function gramsToPounds(grams: number): number {
  return grams / GRAMS_PER_POUND;
}
