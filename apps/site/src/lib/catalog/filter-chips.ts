import type { I18n } from "@/lib/i18n/translator";
import { countryName } from "./countries";
import { displayRange } from "./display";
import {
  filterOptionLabel,
  filterTitle,
  paramFilters,
  withChoice,
  withFeature,
  withRange,
  type FilterState,
} from "./filters";

/** 已选条件的一个小标签（功能 7.10）：显示什么、去掉它之后条件变成什么。 */
export interface FilterChip {
  id: string;
  label: string;
  without: FilterState;
}

export function filterChips(i18n: I18n, filters: FilterState): FilterChip[] {
  const chips: FilterChip[] = filters.brands.map((brand) => ({
    id: `brand:${brand}`,
    label: brand,
    without: { ...filters, brands: filters.brands.filter((b) => b !== brand) },
  }));
  for (const code of filters.countries) {
    chips.push({
      id: `country:${code}`,
      label: countryName(i18n, code),
      without: { ...filters, countries: filters.countries.filter((c) => c !== code) },
    });
  }
  for (const filter of paramFilters(i18n.site)) {
    if (filter.control === "choice") {
      const value = filters.choices[filter.id];
      if (value === undefined) continue;
      chips.push({
        id: filter.id,
        label: i18n.maybe(["filters", filter.id, "chips", value]) ?? filterOptionLabel(i18n, filter, value),
        without: withChoice(filters, filter.id, null),
      });
    } else if (filter.control === "range") {
      const selected = filters.ranges[filter.id];
      if (selected === undefined) continue;
      const range = displayRange(i18n, filter.param, selected).text;
      chips.push({
        id: filter.id,
        label:
          i18n.maybe(["filters", filter.id, "chip"], { range }) ??
          i18n.t("filterPanel.rangeChip", { title: filterTitle(i18n, filter), range }),
        without: withRange(filters, filter.id, null),
      });
    } else if (filters.features.includes(filter.id)) {
      chips.push({
        id: filter.id,
        label: i18n.maybe(["filters", filter.id, "chip"]) ?? filterTitle(i18n, filter),
        without: withFeature(filters, filter.id, false),
      });
    }
  }
  if (filters.includeUnavailable) {
    chips.push({
      id: "availability",
      label: i18n.t("filterPanel.includingUnavailable"),
      without: { ...filters, includeUnavailable: false },
    });
  }
  return chips;
}
