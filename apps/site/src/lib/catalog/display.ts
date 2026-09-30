import type { I18n } from "@/lib/i18n/translator";
import { formatNumeric, type DisplayValue } from "@/lib/i18n/units";
import { isPhraseDisplay } from "@/lib/i18n/value-phrases";
import { paramOf } from "@/lib/site/model";
import { countryName } from "./countries";
import type { NumericRange, Spec } from "./types";

// 参数值在页面上的写法：选项写这种语言的叫法，数值按语言的单位习惯写（功能 6.5、13.4、13.7）。

export type { DisplayValue };

function capitalize(text: string): string {
  return text.length === 0 ? text : text[0]!.toUpperCase() + text.slice(1);
}

function spanOf(spec: Spec): NumericRange | undefined {
  if (spec.kind === "number") return { min: spec.value, max: spec.value };
  if (spec.kind === "range") return { min: spec.min, max: spec.max };
  return undefined;
}

/** 选项值的叫法，例如 stepless → Stepless；语言文件没写时把原值首字母大写。 */
export function optionLabel(i18n: I18n, key: string, value: string): string {
  return i18n.maybe(["params", key, "options", value]) ?? capitalize(value);
}

export function flagLabel(i18n: I18n, value: boolean): string {
  return i18n.t(value ? "format.yes" : "format.no");
}

/** 按参数定义把一个值排成界面上的文字；没有值返回 null，界面显示「—」（功能 6.5）。 */
export function displaySpec(i18n: I18n, key: string, spec: Spec | undefined): DisplayValue | null {
  if (spec === undefined) return null;
  const def = paramOf(i18n.site, key);
  switch (spec.kind) {
    case "enum":
      return { text: optionLabel(i18n, key, spec.value) };
    case "text":
      // 国家显示国家名；厂家原话按语言找译文（查漏译时用同一个判断，见 i18n/value-phrases.ts）；网址原样。
      if (def.display === "country") return { text: countryName(i18n, spec.value) };
      return { text: isPhraseDisplay(def.display) ? i18n.value(spec.value) : spec.value };
    case "boolean":
      return { text: flagLabel(i18n, spec.value) };
    case "multiselect":
      return spec.value.length === 0
        ? null
        : { text: spec.value.map((value) => optionLabel(i18n, key, value)).join(i18n.t("format.listSeparator")) };
    case "number":
    case "range":
      return formatNumeric(i18n, def, spanOf(spec)!);
  }
}

/** 一行写完的文字，例如「11 lb (5 kg)」，问答和差异摘要里用。 */
export function inlineText(value: DisplayValue): string {
  return value.metric ? `${value.text} (${value.metric})` : value.text;
}

export function displayInline(i18n: I18n, key: string, spec: Spec | undefined): string | null {
  const value = displaySpec(i18n, key, spec);
  return value === null ? null : inlineText(value);
}

/** 一段数值范围的写法，筛选小标签和搜索框里用，例如 50–60 mm。 */
export function displayRange(i18n: I18n, key: string, range: NumericRange): DisplayValue {
  return formatNumeric(i18n, paramOf(i18n.site, key), range);
}
