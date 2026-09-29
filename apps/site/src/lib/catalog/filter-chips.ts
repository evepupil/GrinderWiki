import { countryName } from "./countries";
import type { FilterState } from "./filters";
import { formatBurr, formatWeight } from "./format";
import { ADJUSTMENT_LABELS, BURR_SHAPE_LABELS, GRINDER_TYPE_LABELS, labelOf } from "./labels";

/** 已选条件的一个小标签（功能 7.10）：显示什么、去掉它之后条件变成什么。 */
export interface FilterChip {
  id: string;
  label: string;
  without: FilterState;
}

export function filterChips(filters: FilterState): FilterChip[] {
  const chips: FilterChip[] = filters.brands.map((brand) => ({
    id: `brand:${brand}`,
    label: brand,
    without: { ...filters, brands: filters.brands.filter((b) => b !== brand) },
  }));
  for (const code of filters.countries) {
    chips.push({
      id: `country:${code}`,
      label: countryName(code),
      without: { ...filters, countries: filters.countries.filter((c) => c !== code) },
    });
  }
  if (filters.type !== null) {
    chips.push({
      id: "type",
      label: labelOf(GRINDER_TYPE_LABELS, filters.type) ?? filters.type,
      without: { ...filters, type: null },
    });
  }
  if (filters.shape !== null) {
    chips.push({
      id: "shape",
      label: labelOf(BURR_SHAPE_LABELS, filters.shape) ?? filters.shape,
      without: { ...filters, shape: null },
    });
  }
  if (filters.adjustment !== null) {
    chips.push({
      id: "adjustment",
      label: labelOf(ADJUSTMENT_LABELS, filters.adjustment) ?? filters.adjustment,
      without: { ...filters, adjustment: null },
    });
  }
  if (filters.burr !== null) {
    chips.push({ id: "burr", label: `Burrs ${formatBurr(filters.burr)}`, without: { ...filters, burr: null } });
  }
  if (filters.weight !== null) {
    chips.push({
      id: "weight",
      label: `Weight ${formatWeight(filters.weight).us}`,
      without: { ...filters, weight: null },
    });
  }
  if (filters.scale) {
    chips.push({ id: "scale", label: "Built-in scale", without: { ...filters, scale: false } });
  }
  if (filters.includeUnavailable) {
    chips.push({
      id: "availability",
      label: "Including discontinued",
      without: { ...filters, includeUnavailable: false },
    });
  }
  return chips;
}
