import { numericSpan } from "@/lib/catalog/specs";
import type { Product } from "@/lib/catalog/types";
import { defaultTextDisplay } from "@/lib/i18n/value-phrases";
import type { Condition, DisplayConfig, DisplayKind, SiteBundle } from "./schema";

// 站点模型：把站点包里的参数定义和展示配置整理成网页各处直接用的样子。
// 服务端从站点包建，浏览器端从页面带来的同一份配置建，两边算出来的结果一致。

/**
 * 浏览器端也要的那部分站点包：站点配置、参数定义、展示配置（不含各语言文字），
 * 加上构建时按默认语言算好的术语页网址片段（各语言共用同一个网址）。
 */
export type SiteSpec = Pick<SiteBundle, "site" | "parameters" | "display" | "icons"> & {
  termSlugs: Readonly<Record<string, string>>;
};

export type SiteConfig = SiteSpec["site"];

export interface ParamDef {
  key: string;
  type: "number" | "text" | "boolean" | "enum" | "multiselect";
  /** 存储单位，例如 mm、g、W；非数值参数为 null。 */
  unit: string | null;
  options: readonly string[];
  display: DisplayKind;
  better: "higher" | "lower" | undefined;
  /** 参数表里画同类位置刻度。 */
  position: boolean;
  /** 产品满足其中任何一个条件时，这个参数对它不适用：来自这个参数自己的 hideWhen，和它所在分组的 hideWhen。 */
  inapplicableWhen: readonly Condition[];
}

export interface SiteModel {
  spec: SiteSpec;
  config: SiteConfig;
  display: DisplayConfig;
  /** 参数表里显示的参数，按分组顺序排。 */
  params: readonly ParamDef[];
  /** 全部参数，包括参数表里不显示的（例如说明书链接）。 */
  paramByKey: ReadonlyMap<string, ParamDef>;
}

/** 标价参数能用的存储单位（功能 13.10）。 */
const CURRENCIES: ReadonlySet<string> = new Set(["USD", "JPY"]);

function defaultDisplay(parameter: SiteSpec["parameters"][number]): DisplayKind {
  switch (parameter.type) {
    case "enum":
      return "option";
    case "multiselect":
      return "list";
    case "boolean":
      return "flag";
    case "text":
      return defaultTextDisplay(parameter.format);
    case "number":
      if (parameter.unit === "year") return "year";
      if (parameter.unit === "g") return "mass";
      if (parameter.unit === "mm") return "length";
      if (parameter.unit !== null && CURRENCIES.has(parameter.unit)) return "currency";
      return "number";
  }
}

/** 每个参数在哪些条件下对产品不适用：分组写了 hideWhen 的，组里每个参数都算；参数自己写的也算。 */
function inapplicableConditions(display: DisplayConfig): Map<string, Condition[]> {
  const result = new Map<string, Condition[]>();
  const add = (key: string, condition: Condition) => result.set(key, [...(result.get(key) ?? []), condition]);
  for (const group of display.specGroups) {
    if (group.hideWhen !== undefined) group.parameters.forEach((key) => add(key, group.hideWhen!));
  }
  for (const [key, shown] of Object.entries(display.parameters)) {
    if (shown.hideWhen !== undefined) add(key, shown.hideWhen);
  }
  return result;
}

export function createSiteModel(spec: SiteSpec): SiteModel {
  const paramByKey = new Map<string, ParamDef>();
  const inapplicable = inapplicableConditions(spec.display);
  for (const parameter of spec.parameters) {
    const shown = spec.display.parameters[parameter.key];
    paramByKey.set(parameter.key, {
      key: parameter.key,
      type: parameter.type,
      unit: parameter.unit,
      options: parameter.options,
      display: shown?.display ?? defaultDisplay(parameter),
      better: shown?.better,
      position: shown?.position ?? false,
      inapplicableWhen: inapplicable.get(parameter.key) ?? [],
    });
  }
  const params = spec.display.specGroups.flatMap((group) =>
    group.parameters.flatMap((key) => paramByKey.get(key) ?? []),
  );
  const model: SiteModel = { spec, config: spec.site, display: spec.display, params, paramByKey };
  const problems = checkReferences(model);
  if (problems.length > 0) throw new Error(`站点包的展示配置有问题：\n- ${problems.join("\n- ")}`);
  return model;
}

/** 卡片灰字、榜单灰字里代表品牌名的写法。 */
export const BRAND_FACT = "@brand";

/** 按键取参数定义；键写错是站点包的错，直接报出来。 */
export function paramOf(site: SiteModel, key: string): ParamDef {
  const def = site.paramByKey.get(key);
  if (def === undefined) throw new Error(`站点包里没有参数「${key}」`);
  return def;
}

const NUMERIC: ReadonlySet<DisplayKind> = new Set([
  "number",
  "year",
  "mass",
  "capacity",
  "length",
  "millimeters",
  "currency",
  "duration",
]);

export function isNumeric(def: ParamDef): boolean {
  return def.type === "number" && NUMERIC.has(def.display);
}

/** 一款产品是否满足条件（场景、分组隐藏、问答来源都用它）。 */
export function matchesCondition(site: SiteModel, product: Product, condition: Condition): boolean {
  for (const [key, expected] of Object.entries(condition)) {
    const def = site.paramByKey.get(key);
    const spec = product.specs[key];
    if (typeof expected === "string") {
      if (def?.type === "multiselect") {
        if (spec?.kind !== "multiselect" || !spec.value.includes(expected)) return false;
      } else if (spec?.kind !== "enum" || spec.value !== expected) {
        return false;
      }
    } else if (typeof expected === "boolean") {
      if (spec?.kind !== "boolean" || spec.value !== expected) return false;
    } else {
      // 数值条件比的是上限：厂家给范围时取大的一端；没有这项数值的不算满足。
      const span = numericSpan(product, key);
      if (span === undefined) return false;
      if (expected.atLeast !== undefined && span.max < expected.atLeast) return false;
      if (expected.atMost !== undefined && span.max > expected.atMost) return false;
    }
  }
  return true;
}

/** 检查展示配置里提到的参数、场景、排序都存在，类型也对得上；有错一次列全。 */
function checkReferences(site: SiteModel): string[] {
  const problems: string[] = [];
  const display = site.display;
  const has = (key: string) => site.paramByKey.has(key);
  const need = (where: string, key: string) => {
    if (!has(key)) problems.push(`${where}：没有参数「${key}」`);
  };
  const needNumeric = (where: string, key: string, better = false) => {
    const def = site.paramByKey.get(key);
    if (def === undefined) problems.push(`${where}：没有参数「${key}」`);
    else if (!isNumeric(def)) problems.push(`${where}：「${key}」不是数值参数`);
    else if (better && def.better === undefined) problems.push(`${where}：「${key}」没写 better（哪个方向算更好）`);
  };
  const needType = (where: string, key: string, type: ParamDef["type"]) => {
    const def = site.paramByKey.get(key);
    if (def === undefined) problems.push(`${where}：没有参数「${key}」`);
    else if (def.type !== type) problems.push(`${where}：「${key}」应该是 ${type} 类型`);
  };
  const conditionKeys = (where: string, condition: Condition) =>
    Object.keys(condition).forEach((key) => need(where, key));
  const sceneIds = new Set(display.scenes.map((scene) => scene.id));
  const needScene = (where: string, id: string) => {
    if (!sceneIds.has(id)) problems.push(`${where}：没有场景「${id}」`);
  };
  const sortIds = new Set([
    "newest",
    "name",
    ...display.sort.fields.flatMap((field) => [`${field.id}-asc`, `${field.id}-desc`]),
  ]);
  const needSort = (where: string, id: string) => {
    if (!sortIds.has(id)) problems.push(`${where}：没有排序「${id}」`);
  };

  Object.entries(display.parameters).forEach(([key, shown]) => {
    need("parameters", key);
    if (shown.hideWhen) conditionKeys(`parameters.${key}.hideWhen`, shown.hideWhen);
  });
  for (const def of site.paramByKey.values()) {
    if (def.display === "currency" && (def.unit === null || !CURRENCIES.has(def.unit))) {
      problems.push(`parameters.${def.key}：按标价显示的参数，存储单位要是 USD 或 JPY`);
    }
  }
  display.specGroups.forEach((group) => {
    group.parameters.forEach((key) => need(`specGroups.${group.id}`, key));
    if (group.hideWhen) conditionKeys(`specGroups.${group.id}.hideWhen`, group.hideWhen);
  });
  display.scenes.forEach((scene) => conditionKeys(`scenes.${scene.id}`, scene.when));
  const filterIds = new Set<string>();
  display.filters.forEach((filter) => {
    if ("builtin" in filter) return;
    filterIds.add(filter.id);
    const where = `filters.${filter.id}`;
    if (filter.control === "choice") needType(where, filter.param, "enum");
    if (filter.control === "range") needNumeric(where, filter.param);
    if (filter.control === "feature") needType(where, filter.param, "boolean");
  });
  display.search.segments.forEach((segment) => {
    if (!filterIds.has(segment.filter)) problems.push(`search：没有筛选「${segment.filter}」`);
  });
  if (display.sort.newest !== undefined) needNumeric("sort.newest", display.sort.newest);
  display.sort.fields.forEach((field) => needNumeric(`sort.${field.id}`, field.param));
  display.table.columns.forEach((key) => need("table.columns", key));
  display.table.defaults.forEach((key) => {
    if (!display.table.columns.includes(key)) problems.push(`table.defaults：「${key}」不在 columns 里`);
  });
  display.home.sections.forEach((section) => {
    needScene("home.sections", section.scene);
    needSort("home.sections", section.sort);
  });
  needNumeric("card.headline", display.card.headline);
  const needFacts = (where: string, keys: readonly string[]) =>
    keys.forEach((key) => {
      if (key !== BRAND_FACT) need(where, key);
    });
  needFacts("card.lines", display.card.lines.flat());
  needFacts("picker", display.picker);
  needFacts("rankings.facts", display.rankings.facts);
  need("card.emphasis", display.card.emphasis);
  need("keyFacts.headline", display.keyFacts.headline);
  need("keyFacts.fallback", display.keyFacts.fallback);
  need("keyFacts.secondary", display.keyFacts.secondary);
  display.keyFacts.cells.forEach((key) => need("keyFacts.cells", key));
  if (display.keyFacts.manual) need("keyFacts.manual", display.keyFacts.manual);
  display.summaryLine.forEach((key) => need("summaryLine", key));
  display.highlights.forEach((item) => {
    const where = `highlights.${item.id}`;
    need(where, item.param);
    if (item.kind === "value" && item.iconBy) need(where, item.iconBy.param);
    if (item.kind === "option") {
      needType(where, item.param, "enum");
      if (item.detail) need(where, item.detail.param);
    }
    if (item.kind === "flag") needType(where, item.param, "boolean");
    if (item.kind === "scene") needScene(where, item.scene);
  });
  display.questions.forEach((question) => {
    const where = `questions.${question.id}`;
    [...question.params, ...(question.requireAny ?? [])].forEach((key) => need(where, key));
    Object.entries(question.citeOnly ?? {}).forEach(([key, condition]) => {
      need(where, key);
      conditionKeys(where, condition);
    });
  });
  display.superlatives.forEach((key) => needNumeric("superlatives", key, true));
  display.rankings.scopes.forEach((scope) => {
    if (scope.scene) needScene(`rankings.scopes.${scope.id}`, scope.scene);
  });
  display.rankings.metrics.forEach((metric) => needNumeric(`rankings.${metric.slug}`, metric.param, true));
  display.differences.options.forEach((key) => needType("differences.options", key, "enum"));
  display.differences.numbers.forEach((key) => needNumeric("differences.numbers", key, true));
  display.differences.flags.forEach((key) => needType("differences.flags", key, "boolean"));
  display.similarity.options.forEach((item) => need("similarity.options", item.param));
  display.similarity.numbers.forEach((item) => needNumeric("similarity.numbers", item.param));
  needType("position.peers", display.position.peers, "enum");
  Object.entries(display.glossary.links).forEach(([key, links]) => {
    need("glossary.links", key);
    links.forEach((link) => {
      if ("scene" in link) needScene(`glossary.links.${key}`, link.scene);
      else needSort(`glossary.links.${key}`, link.sort);
    });
  });
  return problems;
}
