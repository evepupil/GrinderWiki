import { displayOrder, paramDescription, paramName } from "@/lib/catalog/parameters";
import { numberSources } from "@/lib/catalog/sources";
import { productHref, productName } from "@/lib/catalog/specs";
import type { Product, Spec } from "@/lib/catalog/types";
import { keysInState } from "@/lib/catalog/value-status";
import { absoluteUrl } from "@/lib/i18n/paths";
import type { I18n } from "@/lib/i18n/translator";
import type { ParamDef, SiteConfig } from "@/lib/site/model";
import { latestCheckedAt } from "./site-pages";
import { productJson } from "./product-files";

// 整库下载（数据页 /data/）：全部产品的参数做成表格和 JSON 两种文件，给想自己分析、做表格或接进程序的人用。
// 和产品页、每款产品的 JSON 同一批数据；只用默认语言写；没有值的格子是空的，哪些是厂家没公布、
// 哪些是来源说法不一，分别写在 not_published 和 disputed 两列里。

export const DATASET_FORMAT = 1;

export interface DatasetPaths {
  readonly specsCsv: string;
  readonly sourcesCsv: string;
  readonly json: string;
}

/** 三个文件在网站上的路径，用站点的标识命名，例如 /data/grinders.csv。 */
export function datasetPaths(config: Pick<SiteConfig, "id">): DatasetPaths {
  return {
    specsCsv: `/data/${config.id}.csv`,
    sourcesCsv: `/data/${config.id}-sources.csv`,
    json: `/data/${config.id}.json`,
  };
}

export interface DatasetFile {
  readonly path: string;
  readonly content: string;
}

/** 表格里一个格子：含逗号、引号、换行时加引号包起来。 */
function cell(text: string): string {
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function row(values: readonly string[]): string {
  return values.map(cell).join(",");
}

/** 一个参数在表头上的叫法：键，数值参数再带上单位，例如 burr_diameter_mm；键里已经写了单位的不重复。 */
export function columnName(def: Pick<ParamDef, "key" | "unit">): string {
  const { key, unit } = def;
  if (unit === null || unit === "year" || unit === "count") return key;
  const suffix = unit.toLowerCase().replace("/", "_per_");
  return key.endsWith(suffix) ? key : `${key}_${suffix}`;
}

/** 参数值写进格子：数值写数字（存储单位），范围写 35-40，是非写 true、false，多选用分号隔开。 */
export function specCell(spec: Spec | undefined): string {
  if (spec === undefined) return "";
  switch (spec.kind) {
    case "number":
      return String(spec.value);
    case "range":
      return `${String(spec.min)}-${String(spec.max)}`;
    case "boolean":
      return spec.value ? "true" : "false";
    case "multiselect":
      return spec.value.join("; ");
    case "enum":
    case "text":
      return spec.value;
  }
}

function shownKeys(i18n: I18n): string[] {
  return i18n.site.params.map((def) => def.key);
}

export function specsCsv(i18n: I18n, products: readonly Product[]): string {
  const config = i18n.site.config;
  const params = i18n.site.params;
  const keys = shownKeys(i18n);
  const header = [
    "slug",
    "name",
    "brand",
    "brand_country",
    "url",
    "availability",
    "official_url",
    "checked_at",
    "image",
    ...params.map(columnName),
    "not_published",
    "disputed",
  ];
  const lines = [row(header)];
  for (const product of products) {
    const checked = latestCheckedAt([product]);
    lines.push(
      row([
        product.slug,
        productName(product),
        product.brand,
        product.brandCountry ?? "",
        absoluteUrl(config, productHref(i18n, product)),
        product.availability,
        product.officialUrl,
        checked ?? "",
        product.image === null ? "" : absoluteUrl(config, product.image.src),
        ...params.map((def) => specCell(product.specs[def.key])),
        keysInState(i18n.site, product, keys, "notPublished").join("; "),
        keysInState(i18n.site, product, keys, "disputed").join("; "),
      ]),
    );
  }
  return `${lines.join("\n")}\n`;
}

/** 每个有值的参数一行：它的来源网页、来源类别和核查日期；来源编号和产品页上的角标一致。 */
export function sourcesCsv(i18n: I18n, products: readonly Product[]): string {
  const order = displayOrder(i18n.site);
  const lines = [row(["slug", "parameter", "source", "source_url", "source_title", "source_kind", "retrieved_at"])];
  for (const product of products) {
    const numbering = numberSources(product, order);
    for (const key of order) {
      for (const mark of numbering.marksFor(key)) {
        const source = numbering.sources.find((item) => item.number === mark.number);
        if (source === undefined) continue;
        lines.push(
          row([product.slug, key, String(mark.number), source.url, source.title, source.kind, source.retrievedAt]),
        );
      }
    }
  }
  return `${lines.join("\n")}\n`;
}

/** 全部产品的 JSON：参数定义，加每款产品的完整数据（和每款自己的 JSON 文件同一种写法）。 */
export function datasetJson(i18n: I18n, products: readonly Product[]): object {
  const config = i18n.site.config;
  return {
    formatVersion: DATASET_FORMAT,
    site: config.name,
    url: absoluteUrl(config, "/"),
    updated: latestCheckedAt(products),
    count: products.length,
    parameters: i18n.site.params.map((def) => ({
      key: def.key,
      column: columnName(def),
      name: paramName(i18n, def.key),
      description: paramDescription(i18n, def.key),
      type: def.type,
      unit: def.unit,
      ...(def.options.length > 0 ? { options: def.options } : {}),
    })),
    products: products.map((product) => productJson(i18n, product)),
  };
}

/** 表格文件开头的字节顺序标记：Excel 双击打开时靠它认出是 UTF-8，不会把 Mahlkönig 这样的名字显示成乱码。 */
const BOM = String.fromCharCode(0xfeff);

export function datasetFiles(i18n: I18n, products: readonly Product[]): DatasetFile[] {
  const paths = datasetPaths(i18n.site.config);
  return [
    { path: paths.specsCsv, content: `${BOM}${specsCsv(i18n, products)}` },
    { path: paths.sourcesCsv, content: `${BOM}${sourcesCsv(i18n, products)}` },
    { path: paths.json, content: `${JSON.stringify(datasetJson(i18n, products), null, 2)}\n` },
  ];
}
