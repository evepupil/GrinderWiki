import { CATEGORIES } from "./categories";
import { displayInline } from "./display";
import { formatBurr, formatWeight } from "./format";
import { parameterDef } from "./parameters";
import { positionOf } from "./position";
import { booleanValue, enumValue, numericSpan } from "./specs";
import type { Product } from "./types";

// 产品页上由参数拼出来的几段文字：副标题、关键参数一行、要点（功能 6.1、10.1）。

/** 副标题，例如「Electric grinder with flat burrs」。 */
export function typePhrase(product: Product): string {
  const type = enumValue(product, "grinder_type");
  const noun = type === "manual" ? "Manual grinder" : type === "electric" ? "Electric grinder" : "Coffee grinder";
  const shape = enumValue(product, "burr_shape");
  return shape ? `${noun} with ${shape} burrs` : noun;
}

/** 关键参数一行，例如「83 mm burrs · Stepless · 11 lb (5 kg)」。 */
export function keyFactsLine(product: Product): string {
  const burr = numericSpan(product, "burr_diameter");
  const adjustment = displayInline(parameterDef("adjustment")!, product.specs.adjustment);
  const weight = numericSpan(product, "weight");
  const weightText = weight ? formatWeight(weight) : undefined;
  return [
    burr ? `${formatBurr(burr)} burrs` : undefined,
    adjustment ?? undefined,
    weightText ? `${weightText.us} (${weightText.metric})` : undefined,
  ]
    .filter((part) => part !== undefined)
    .join(" · ");
}

export type HighlightKind = "burrs" | "flat-burrs" | "conical-burrs" | "stepless" | "stepped" | "scale" | "portable";

/** 同类位置超过这个比例才说「更大 / 更小」，否则算中等。 */
const NOTABLE_SHARE = 60;

function burrPositionText(larger: number, smaller: number, total: number): string {
  if (total > 0 && larger === total) return "Bigger than every other grinder we list.";
  if (total > 0 && smaller === total) return "Smaller than every other grinder we list.";
  const largerShare = total > 0 ? Math.round((larger / total) * 100) : 0;
  const smallerShare = total > 0 ? Math.round((smaller / total) * 100) : 0;
  if (largerShare >= NOTABLE_SHARE) return `Bigger than ${largerShare}% of the grinders we list.`;
  if (smallerShare >= NOTABLE_SHARE) return `Smaller than ${smallerShare}% of the grinders we list.`;
  return "About average for the grinders we list.";
}

export interface Highlight {
  kind: HighlightKind;
  title: string;
  text: string;
}

const portable = CATEGORIES.find((c) => c.id === "portable")!;

/** 几条要点：磨盘在同类里的位置、调节方式、称重、便携。只写有数据的。 */
export function highlightsOf(product: Product, population: readonly Product[]): Highlight[] {
  const list: Highlight[] = [];

  const burr = numericSpan(product, "burr_diameter");
  if (burr) {
    const shape = enumValue(product, "burr_shape");
    const position = positionOf(product, "burr_diameter", population);
    list.push({
      kind: shape === "flat" ? "flat-burrs" : shape === "conical" ? "conical-burrs" : "burrs",
      title: `${formatBurr(burr)}${shape ? ` ${shape}` : ""} burrs`,
      text: position
        ? burrPositionText(position.larger, position.smaller, position.total)
        : "Burr size from the manufacturer.",
    });
  }

  const adjustment = enumValue(product, "adjustment");
  if (adjustment === "stepless") {
    list.push({
      kind: "stepless",
      title: "Stepless adjustment",
      text: "Grind size changes continuously, with no fixed clicks.",
    });
  } else if (adjustment === "stepped") {
    const settings = product.specs.settings?.kind === "text" ? product.specs.settings.value : undefined;
    list.push({
      kind: "stepped",
      title: "Stepped adjustment",
      text: settings ? `${settings[0]!.toUpperCase()}${settings.slice(1)}.` : "Clicks between fixed settings.",
    });
  }

  if (booleanValue(product, "scale_dosing") === true) {
    list.push({
      kind: "scale",
      title: "Built-in scale",
      text: "Doses by weight, so there is no separate scale to use.",
    });
  }

  const weight = numericSpan(product, "weight");
  if (portable.matches(product) && weight) {
    const { us, metric } = formatWeight(weight);
    list.push({ kind: "portable", title: "Travel-friendly", text: `Weighs ${us} (${metric}).` });
  }

  return list;
}
