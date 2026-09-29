import { GRINDER_TYPE_LABELS } from "./labels";

// 磨豆机的参数定义（功能 15.1 数据结构）：叫什么、放哪一组、怎么显示、哪个方向算更好。
// 以后开新品类时，这份定义改成从各站的品类配置读取。

export const GROUPS = [
  { key: "basics", label: "Basics" },
  { key: "burrs", label: "Burrs" },
  { key: "grinding", label: "Grinding" },
  { key: "size", label: "Capacity & size" },
  { key: "electrical", label: "Electrical" },
] as const;

export type GroupKey = (typeof GROUPS)[number]["key"];

/** 显示方式：数值类按单位换算，其余按原样或选项名显示。 */
export type ParameterFormat =
  "enum" | "text" | "boolean" | "list" | "burr" | "weight" | "capacity" | "length" | "plain" | "country";

export interface ParameterDef {
  key: string;
  label: string;
  group: GroupKey;
  description: string;
  format: ParameterFormat;
  /** 普通数值的单位，例如 W、rpm、g/s。 */
  unit?: string;
  /** 数值越大还是越小算更好；不写就不标更优值（功能 8.3）。 */
  better?: "higher" | "lower";
  /** 对比表里更优值旁的小标签，例如 Largest。 */
  betterLabel?: string;
  /** 在同类里比大小时的说法（功能 10.1），例如 Heavier than / Lighter than。 */
  compare?: { more: string; less: string };
  /** 选项值的显示名。 */
  optionLabels?: Record<string, string>;
}

export const PARAMETERS: readonly ParameterDef[] = [
  {
    key: "grinder_type",
    label: "Type",
    group: "basics",
    format: "enum",
    optionLabels: GRINDER_TYPE_LABELS,
    description: "Electric grinders run on a motor; manual grinders are turned by hand.",
  },
  {
    key: "brew_methods",
    label: "Brew methods",
    group: "basics",
    format: "list",
    description: "Brewing methods the manufacturer lists as compatible.",
  },
  {
    key: "release_year",
    label: "Release year",
    group: "basics",
    format: "plain",
    description: "Year the grinder first went on sale.",
  },
  {
    key: "made_in",
    label: "Made in",
    group: "basics",
    format: "country",
    description: "Where the grinder is made, as the manufacturer states it.",
  },
  { key: "body_material", label: "Body", group: "basics", format: "text", description: "Main material of the body." },
  { key: "handle", label: "Handle", group: "basics", format: "text", description: "Handle design or material." },
  {
    key: "burr_shape",
    label: "Burr shape",
    group: "burrs",
    format: "enum",
    optionLabels: { flat: "Flat", conical: "Conical" },
    description: "Flat burrs are two parallel rings; conical burrs are a cone turning inside a ring.",
  },
  {
    key: "burr_diameter",
    label: "Burr size",
    group: "burrs",
    format: "burr",
    better: "higher",
    betterLabel: "Largest",
    description: "Nominal diameter of the burr set.",
    compare: { more: "Larger than", less: "Smaller than" },
  },
  {
    key: "burr_material",
    label: "Burr material",
    group: "burrs",
    format: "text",
    description: "What the burrs are made of.",
  },
  {
    key: "burr_model",
    label: "Burr model",
    group: "burrs",
    format: "text",
    description: "The manufacturer's name for the burr set.",
  },
  {
    key: "adjustment",
    label: "Adjustment",
    group: "grinding",
    format: "enum",
    optionLabels: { stepped: "Stepped", stepless: "Stepless" },
    description: "Stepped grinders click between fixed settings; stepless ones adjust continuously.",
  },
  {
    key: "settings",
    label: "Settings",
    group: "grinding",
    format: "text",
    description: "Number or names of grind settings, as stated by the manufacturer.",
  },
  {
    key: "adjustment_resolution",
    label: "Adjustment step",
    group: "grinding",
    format: "text",
    description: "Smallest stated change between settings.",
  },
  {
    key: "grind_speed",
    label: "Grind speed",
    group: "grinding",
    format: "plain",
    unit: "g/s",
    better: "higher",
    betterLabel: "Fastest",
    description: "Grams of coffee ground per second.",
    compare: { more: "Faster than", less: "Slower than" },
  },
  {
    key: "scale_dosing",
    label: "Built-in scale",
    group: "grinding",
    format: "boolean",
    description: "Whether the grinder can dose by weight.",
  },
  {
    key: "capacity",
    label: "Hopper",
    group: "size",
    format: "capacity",
    better: "higher",
    betterLabel: "Largest",
    description: "Most beans the hopper holds.",
    compare: { more: "Larger than", less: "Smaller than" },
  },
  {
    key: "weight",
    label: "Weight",
    group: "size",
    format: "weight",
    better: "lower",
    betterLabel: "Lightest",
    description: "Weight without packaging.",
    compare: { more: "Heavier than", less: "Lighter than" },
  },
  {
    key: "height",
    label: "Height",
    group: "size",
    format: "length",
    description: "Overall height.",
    compare: { more: "Taller than", less: "Shorter than" },
  },
  {
    key: "width",
    label: "Width",
    group: "size",
    format: "length",
    description: "Overall width.",
    compare: { more: "Wider than", less: "Narrower than" },
  },
  {
    key: "length",
    label: "Depth",
    group: "size",
    format: "length",
    description: "Overall depth, front to back.",
    compare: { more: "Deeper than", less: "Shallower than" },
  },
  {
    key: "power",
    label: "Power",
    group: "electrical",
    format: "plain",
    unit: "W",
    description: "Rated electrical input power.",
    compare: { more: "More powerful than", less: "Less powerful than" },
  },
  {
    key: "rpm",
    label: "Burr speed",
    group: "electrical",
    format: "plain",
    unit: "rpm",
    description: "How fast the burrs turn.",
    compare: { more: "Faster than", less: "Slower than" },
  },
];

export function parameterDef(key: string): ParameterDef | undefined {
  return PARAMETERS.find((def) => def.key === key);
}

/** 按分组列出参数；手摇磨豆机不显示电气一组。 */
export function groupedParameters(isManual: boolean): { key: GroupKey; label: string; parameters: ParameterDef[] }[] {
  return GROUPS.filter((group) => !(isManual && group.key === "electrical")).map((group) => ({
    key: group.key,
    label: group.label,
    parameters: PARAMETERS.filter((def) => def.group === group.key),
  }));
}
