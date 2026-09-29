import { countryName } from "./countries";
import { formatBurr, formatCapacity, formatLength, formatWeight } from "./format";
import type { ParameterDef } from "./parameters";
import type { NumericRange, Spec } from "./types";

/** 参数显示成什么：主写法，以及括号里的公制写法（有的话）。 */
export interface DisplayValue {
  text: string;
  metric?: string;
}

const oneDecimal = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1 });

function capitalize(text: string): string {
  return text.length === 0 ? text : text[0]!.toUpperCase() + text.slice(1);
}

function spanOf(spec: Spec): NumericRange | undefined {
  if (spec.kind === "number") return { min: spec.value, max: spec.value };
  if (spec.kind === "range") return { min: spec.min, max: spec.max };
  return undefined;
}

/** 按参数定义把一个值排成界面上的文字；没有值返回 null，界面显示「—」（功能 6.5）。 */
export function displaySpec(def: ParameterDef, spec: Spec | undefined): DisplayValue | null {
  if (spec === undefined) return null;
  switch (spec.kind) {
    case "enum":
      return { text: def.optionLabels?.[spec.value] ?? capitalize(spec.value) };
    case "text":
      return { text: def.format === "country" ? countryName(spec.value) : spec.value };
    case "boolean":
      return { text: spec.value ? "Yes" : "No" };
    case "multiselect":
      return spec.value.length === 0 ? null : { text: spec.value.map(capitalize).join(", ") };
    case "number":
    case "range": {
      const span = spanOf(spec)!;
      switch (def.format) {
        case "burr":
          return { text: formatBurr(span) };
        case "weight": {
          const { us, metric } = formatWeight(span);
          return { text: us, metric };
        }
        case "capacity": {
          const { us, metric } = formatCapacity(span);
          return { text: us, metric };
        }
        case "length": {
          const { us, metric } = formatLength(span);
          return { text: us, metric };
        }
        default: {
          const numbers =
            span.min === span.max
              ? oneDecimal.format(span.min)
              : `${oneDecimal.format(span.min)}–${oneDecimal.format(span.max)}`;
          return { text: def.unit ? `${numbers} ${def.unit}` : numbers };
        }
      }
    }
  }
}

/** 一行写完的文字，例如「11 lb (5 kg)」，问答和差异摘要里用。 */
export function displayInline(def: ParameterDef, spec: Spec | undefined): string | null {
  const value = displaySpec(def, spec);
  if (value === null) return null;
  return value.metric ? `${value.text} (${value.metric})` : value.text;
}
