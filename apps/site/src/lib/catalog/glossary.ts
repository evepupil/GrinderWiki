import { booleanValue, enumValue, numericSpan } from "./specs";
import { PARAMETERS, type ParameterDef } from "./parameters";
import type { Product } from "./types";

// 术语（功能 11.3、11.4）：每个参数一页，写是什么、怎么看；常见范围由数据算出。
// 这里是知识类说明，只讲参数本身，不评价具体产品。

/** 术语页用的名称：参数表里简短的叫法在术语页上补全。 */
const NAMES: Partial<Record<string, string>> = {
  grinder_type: "Grinder type",
  body_material: "Body material",
  length: "Depth",
  capacity: "Hopper capacity",
  settings: "Grind settings",
};

/** 「怎么看」的说明，一到两段。 */
const GUIDES: Record<string, string[]> = {
  grinder_type: [
    "Electric grinders suit daily use and larger batches, and are the usual choice for espresso at home.",
    "Manual grinders need no power, are quiet and travel well, but take more time and effort for each dose.",
  ],
  brew_methods: [
    "This is the manufacturer's own list. Espresso needs fine, precise adjustment; filter methods need even, coarser grounds.",
  ],
  release_year: [
    "We show a year only when the manufacturer or its launch announcement states it. A recent release often brings newer burrs and features.",
  ],
  made_in: [
    'Taken from the manufacturer\'s own "Made in" or "Manufactured in" statement; we leave it blank otherwise.',
    "Where a grinder is made can differ from where the brand is based, so the two are listed separately.",
  ],
  body_material: [
    "Metal bodies feel sturdier and add weight; plastic keeps a grinder light. The burrs affect the grind far more than the body.",
  ],
  handle: [
    "On hand grinders, a longer handle takes less effort to turn, and folding or removable handles pack smaller.",
  ],
  burr_shape: [
    "Both shapes can grind well. Flat burrs are common in larger electric grinders; conical burrs are common in hand grinders and compact electric models.",
  ],
  burr_diameter: [
    "Bigger burrs have more cutting surface, so they usually grind faster and stay cooler.",
    "Compare sizes within the same shape: a 48 mm conical set and a 48 mm flat set are not equivalent.",
  ],
  burr_material: [
    "Most burrs are hardened steel; some are ceramic or coated. Material mostly affects how long the burrs stay sharp.",
  ],
  burr_model: ["Makers often reuse burr sets across models. The same burr model means the same cutting geometry."],
  adjustment: [
    "Stepped grinders click between fixed settings, which makes a setting easy to return to.",
    "Stepless grinders adjust continuously, which allows fine tuning between steps — useful for espresso.",
  ],
  settings: [
    "More settings mean finer control, but the count alone doesn't tell you how big each step is. Check the adjustment step when it's listed.",
  ],
  adjustment_resolution: [
    "A smaller step means finer control. Makers state it in different ways — microns per click, or macro and micro steps — so compare like with like.",
  ],
  grind_speed: [
    "Grams of ground coffee per second. It matters for larger batches; for a single dose the difference is a few seconds.",
  ],
  scale_dosing: ["A built-in scale lets the grinder stop at a target weight, so you don't need a separate scale."],
  capacity: [
    "A big hopper suits people who store beans in the grinder. Single-dose grinders have small hoppers because you weigh and grind one dose at a time.",
  ],
  weight: [
    "Heavier electric grinders tend to be sturdier and stay put on the counter. For hand grinders, lighter is easier to hold and to carry.",
  ],
  height: ["Check the height against the space under your cabinets, with the hopper fitted."],
  width: ["Width tells you how much counter space the grinder needs."],
  length: ["Depth matters on shallow counters and shelves."],
  power: [
    "Rated motor power in watts. It hints at how easily the motor handles dense beans; burr size and design matter more.",
  ],
  rpm: ["How fast the burrs turn, in revolutions per minute. Slower burrs can reduce heat and static."],
};

export interface GlossaryTerm {
  key: string;
  slug: string;
  name: string;
  summary: string;
  guide: string[];
  def: ParameterDef;
}

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export const GLOSSARY: readonly GlossaryTerm[] = PARAMETERS.map((def) => {
  const name = NAMES[def.key] ?? def.label;
  return { key: def.key, slug: slugify(name), name, summary: def.description, guide: GUIDES[def.key] ?? [], def };
}).sort((a, b) => a.name.localeCompare(b.name));

export function termBySlug(slug: string): GlossaryTerm | undefined {
  return GLOSSARY.find((term) => term.slug === slug);
}

export function termHref(term: Pick<GlossaryTerm, "slug">): string {
  return `/glossary/${term.slug}/`;
}

export function termForKey(key: string): GlossaryTerm | undefined {
  return GLOSSARY.find((term) => term.key === key);
}

/** 数值参数的分布：全部取值的最小、最大、中位数，以及中间一半落在哪（功能 9.3）。 */
export interface NumericStats {
  count: number;
  min: number;
  max: number;
  median: number;
  low: number;
  high: number;
}

function quantile(sorted: readonly number[], q: number): number {
  const position = (sorted.length - 1) * q;
  const lower = Math.floor(position);
  const upper = Math.ceil(position);
  return sorted[lower]! + (sorted[upper]! - sorted[lower]!) * (position - lower);
}

export function numericStats(products: readonly Product[], key: string): NumericStats | null {
  const values = products
    .flatMap((product) => {
      const span = numericSpan(product, key);
      return span === undefined ? [] : [(span.min + span.max) / 2];
    })
    .sort((a, b) => a - b);
  if (values.length === 0) return null;
  return {
    count: values.length,
    min: values[0]!,
    max: values[values.length - 1]!,
    median: quantile(values, 0.5),
    low: quantile(values, 0.25),
    high: quantile(values, 0.75),
  };
}

/** 选项和是非参数的分布：每个值有几款，从多到少排。 */
export function optionShares(products: readonly Product[], key: string): { value: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const product of products) {
    const option = enumValue(product, key);
    const flag = booleanValue(product, key);
    const value = option ?? (flag === undefined ? undefined : flag ? "yes" : "no");
    if (value !== undefined) counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value));
}

/** 术语页底部「按这个参数看产品」的入口（功能 9.4、12.10）。 */
export function browseLinksFor(key: string): { href: string; label: string }[] {
  switch (key) {
    case "burr_diameter":
      return [{ href: "/?sort=burr-desc", label: "Grinders by burr size" }];
    case "weight":
      return [{ href: "/?sort=weight-asc", label: "Grinders by weight" }];
    case "capacity":
      return [{ href: "/?sort=capacity-desc", label: "Grinders by hopper capacity" }];
    case "burr_shape":
      return [
        { href: "/?c=flat", label: "Flat burr grinders" },
        { href: "/?c=conical", label: "Conical burr grinders" },
      ];
    case "adjustment":
      return [{ href: "/?c=stepless", label: "Stepless grinders" }];
    case "grinder_type":
      return [
        { href: "/?c=electric", label: "Electric grinders" },
        { href: "/?c=manual", label: "Hand grinders" },
      ];
    case "scale_dosing":
      return [{ href: "/?c=scale", label: "Grinders with a built-in scale" }];
    default:
      return [];
  }
}
