import type { NumericRange } from "@/lib/catalog/types";
import type { ParamDef } from "@/lib/site/model";
import type { I18n } from "./translator";

// 数值怎么写（功能 13.7、13.8）：用美国习惯单位的语言写磅、盎司、英寸，括号里给公制；
// 其他语言只写公制。数字的千位分隔、小数点按语言来，例如英语 1,450.5，德语 1.450,5。

const GRAMS_PER_POUND = 453.59237;
const GRAMS_PER_OUNCE = 28.349523125;
const MM_PER_INCH = 25.4;

/** 数值后面写的单位；年份、个数（例如硬度 HRC、档位数）这类数值不写单位。 */
function shownUnit(def: ParamDef): string | null {
  return def.unit === "year" || def.unit === "count" ? null : def.unit;
}

/** 一个值在界面上的写法：主写法，以及美国单位时括号里的公制写法。 */
export interface DisplayValue {
  text: string;
  metric?: string;
}

function unitLabel(i18n: I18n, unit: string): string {
  return i18n.maybe(["units", unit]) ?? unit;
}

function spanText(range: NumericRange, format: (value: number) => string): string {
  return range.min === range.max ? format(range.min) : `${format(range.min)}–${format(range.max)}`;
}

function withUnit(i18n: I18n, range: NumericRange, format: (value: number) => string, unit: string): string {
  return `${spanText(range, format)} ${unitLabel(i18n, unit)}`;
}

const oneDecimal = (i18n: I18n) => (value: number) => i18n.number(value, { maximumFractionDigits: 1 });
const whole = (i18n: I18n) => (value: number) => i18n.number(value, { maximumFractionDigits: 0 });

function metricMass(i18n: I18n, grams: NumericRange): string {
  return grams.max >= 1000
    ? withUnit(i18n, grams, (g) => oneDecimal(i18n)(g / 1000), "kg")
    : withUnit(i18n, grams, whole(i18n), "g");
}

function usMass(i18n: I18n, grams: NumericRange): string {
  return grams.max >= GRAMS_PER_POUND
    ? withUnit(i18n, grams, (g) => oneDecimal(i18n)(g / GRAMS_PER_POUND), "lb")
    : withUnit(i18n, grams, (g) => oneDecimal(i18n)(g / GRAMS_PER_OUNCE), "oz");
}

/** 按参数的显示方式和这种语言的单位习惯，把一个数值（或厂家给的范围）写出来。 */
export function formatNumeric(i18n: I18n, def: ParamDef, range: NumericRange): DisplayValue {
  const us = i18n.locale.units === "us";
  switch (def.display) {
    case "mass":
      return us ? { text: usMass(i18n, range), metric: metricMass(i18n, range) } : { text: metricMass(i18n, range) };
    case "capacity": {
      const metric = withUnit(i18n, range, whole(i18n), "g");
      return us
        ? { text: withUnit(i18n, range, (g) => oneDecimal(i18n)(g / GRAMS_PER_OUNCE), "oz"), metric }
        : { text: metric };
    }
    case "length": {
      const metric = withUnit(i18n, range, whole(i18n), "mm");
      return us
        ? { text: withUnit(i18n, range, (mm) => oneDecimal(i18n)(mm / MM_PER_INCH), "in"), metric }
        : { text: metric };
    }
    // 磨盘直径这类尺寸，各国零售商都写毫米，所以不换算。
    case "millimeters":
      return { text: withUnit(i18n, range, whole(i18n), "mm") };
    case "year":
      return { text: spanText(range, (value) => i18n.number(value, { useGrouping: false, maximumFractionDigits: 0 })) };
    // 标价（功能 13.10）：存储单位就是货币（USD、JPY），整数不带小数，带角分的保留两位。
    // 中文里人民币也写 ¥，日元按名字写成「5,000 日元」，免得看成人民币；其他按语言写货币符号（$699、¥5,000）。
    case "currency": {
      const currency = def.unit ?? "USD";
      if (currency === "JPY" && i18n.locale.tag.toLowerCase().startsWith("zh")) {
        const name = new Intl.DisplayNames(i18n.locale.tag, { type: "currency" }).of(currency) ?? currency;
        return { text: `${spanText(range, whole(i18n))} ${name}` };
      }
      return {
        text: spanText(range, (value) =>
          i18n.number(value, {
            style: "currency",
            currency,
            minimumFractionDigits: 0,
            maximumFractionDigits: 2,
          }),
        ),
      };
    }
    // 时长（保修期限，存成月）：两端都是整年的写成年，其他写成月；单复数按语言的规则。
    case "duration": {
      const wholeYears = range.min % 12 === 0 && range.max % 12 === 0;
      const shown = wholeYears ? { min: range.min / 12, max: range.max / 12 } : range;
      const word = i18n.t(wholeYears ? "format.years" : "format.months", { count: shown.max });
      return { text: `${spanText(shown, oneDecimal(i18n))} ${word}` };
    }
    default: {
      const unit = shownUnit(def);
      return {
        text: unit === null ? spanText(range, oneDecimal(i18n)) : withUnit(i18n, range, oneDecimal(i18n), unit),
      };
    }
  }
}

/** 数值筛选的刻度：滑块按存储单位走，输入框按这种语言习惯的单位显示。 */
export interface RangeScale {
  unit: string;
  toDisplay: (value: number) => number;
  fromDisplay: (value: number) => number;
  decimals: number;
}

const identity = (value: number) => value;

export function rangeScale(i18n: I18n, def: ParamDef, step: number): RangeScale {
  const us = i18n.locale.units === "us";
  switch (def.display) {
    case "mass":
      return us
        ? {
            unit: unitLabel(i18n, "lb"),
            toDisplay: (g) => g / GRAMS_PER_POUND,
            fromDisplay: (lb) => lb * GRAMS_PER_POUND,
            decimals: 1,
          }
        : { unit: unitLabel(i18n, "kg"), toDisplay: (g) => g / 1000, fromDisplay: (kg) => kg * 1000, decimals: 1 };
    case "capacity":
      return us
        ? {
            unit: unitLabel(i18n, "oz"),
            toDisplay: (g) => g / GRAMS_PER_OUNCE,
            fromDisplay: (oz) => oz * GRAMS_PER_OUNCE,
            decimals: 1,
          }
        : { unit: unitLabel(i18n, "g"), toDisplay: identity, fromDisplay: identity, decimals: 0 };
    case "length":
      return us
        ? {
            unit: unitLabel(i18n, "in"),
            toDisplay: (mm) => mm / MM_PER_INCH,
            fromDisplay: (inches) => inches * MM_PER_INCH,
            decimals: 1,
          }
        : { unit: unitLabel(i18n, "mm"), toDisplay: identity, fromDisplay: identity, decimals: 0 };
    case "millimeters":
      return { unit: unitLabel(i18n, "mm"), toDisplay: identity, fromDisplay: identity, decimals: 0 };
    default: {
      const unit = shownUnit(def);
      return {
        unit: unit === null ? "" : unitLabel(i18n, unit),
        toDisplay: identity,
        fromDisplay: identity,
        decimals: step < 1 ? 1 : 0,
      };
    }
  }
}
