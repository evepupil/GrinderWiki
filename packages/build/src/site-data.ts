import { looksAnnotated } from "@wiki-forge/catalog";
import type { NumericRange, ParameterDefinition, ProductFact, SourceKind, StoredProduct } from "@wiki-forge/catalog";

// 把主库里的一款产品整理成网站数据文件里的样子（apps/site/src/lib/catalog/types.ts 会再检查一遍）。
// 只放确定的参数；说法不一的参数、主库内部信息都不导出。

export type SiteSpec =
  | { readonly kind: "number"; readonly value: number; readonly unit?: string }
  | { readonly kind: "range"; readonly min: number; readonly max: number; readonly unit?: string }
  | { readonly kind: "boolean"; readonly value: boolean }
  | { readonly kind: "multiselect"; readonly value: readonly string[] }
  | { readonly kind: "enum" | "text"; readonly value: string };

export interface SiteSource {
  readonly url: string;
  readonly title: string;
  /** 只保留日期部分，例如 2026-09-29。 */
  readonly retrievedAt: string;
  readonly kind: SourceKind;
}

export interface SiteCitation {
  /** 在这款产品的来源列表里的位置。 */
  readonly source: number;
  readonly quote: string;
}

export interface SiteImage {
  readonly src: string;
  readonly width: number;
  readonly height: number;
  readonly alt: string;
  readonly opaque: boolean;
  readonly background: string | null;
}

export interface SiteRelations {
  readonly series: string | null;
  readonly family: string | null;
  readonly previousSlug: string | null;
  readonly variantSlugs: readonly string[];
}

export interface SiteProduct {
  readonly slug: string;
  readonly brand: string;
  readonly model: string;
  readonly aliases: readonly string[];
  readonly availability: StoredProduct["availability"];
  readonly officialUrl: string;
  /** 主图：产品图里的第一张；没有图时为空。列表、卡片、分享预览图都用它。 */
  readonly image: SiteImage | null;
  /** 全部产品图，第一张就是主图；产品页的图片组件用它。 */
  readonly gallery: readonly SiteImage[];
  readonly specs: Readonly<Record<string, SiteSpec>>;
  readonly sources: readonly SiteSource[];
  readonly citations: Readonly<Record<string, readonly SiteCitation[]>>;
  /** 来源说法不一、先不上网站的参数键（只带键，不带候选值），页面上写「来源说法不一」。 */
  readonly disputed: readonly string[];
  /** 同系列、上一代、同型号其他版本；没录入时为空。 */
  readonly relations: SiteRelations | null;
}

/**
 * 引用照来源原话，只把换行和多余空格并成一个空格。日文、中文页面的原话一个字都不改。
 * 英文原话里夹着中文批注和全角标点的（旧版收集留下的，检查命令会提醒），作为保险在导出时清掉：
 * 含中文的全角括号整段删掉，其余全角标点换成半角，残留的中文字符删掉。
 */
export function cleanQuote(text: string): string {
  const collapsed = text.replace(/\s+/g, " ").trim();
  if (!looksAnnotated(collapsed)) return collapsed;
  return collapsed
    .replace(/（[^）]*[㐀-鿿][^）]*）/g, " ")
    .replace(/（/g, "(")
    .replace(/）/g, ") ")
    .replace(/；/g, "; ")
    .replace(/：/g, ": ")
    .replace(/，/g, ", ")
    .replace(/。/g, ". ")
    .replace(/[㐀-鿿]+/g, " ")
    .replace(/\s+/g, " ")
    .replace(/\s+([),.;:])/g, "$1")
    .trim();
}

function isRange(value: ProductFact["value"]): value is NumericRange {
  return typeof value === "object" && !Array.isArray(value);
}

function isList(value: ProductFact["value"]): value is readonly string[] {
  return Array.isArray(value);
}

export function toSiteSpec(fact: ProductFact, definition: ParameterDefinition | undefined): SiteSpec {
  const { value } = fact;
  const unit = fact.unit === null ? {} : { unit: fact.unit };
  if (typeof value === "number") return { kind: "number", value, ...unit };
  if (typeof value === "boolean") return { kind: "boolean", value };
  if (isList(value)) return { kind: "multiselect", value };
  if (isRange(value)) return { kind: "range", min: value.min, max: value.max, ...unit };
  return { kind: definition?.type === "enum" ? "enum" : "text", value };
}

/**
 * 来源按网址合并：同一个网页在一款产品里只算一个来源、只占一个编号；
 * 每个参数保留自己的原文摘录，点开角标时显示。
 */
export function groupSources(facts: Readonly<Record<string, ProductFact>>): {
  sources: SiteSource[];
  citations: Record<string, SiteCitation[]>;
} {
  const sources: SiteSource[] = [];
  const citations: Record<string, SiteCitation[]> = {};
  for (const key of Object.keys(facts).sort()) {
    for (const source of facts[key]?.sources ?? []) {
      let index = sources.findIndex((existing) => existing.url === source.url);
      if (index === -1) {
        index =
          sources.push({
            url: source.url,
            title: source.title,
            retrievedAt: source.retrievedAt.slice(0, 10),
            kind: source.kind,
          }) - 1;
      }
      (citations[key] ??= []).push({ source: index, quote: cleanQuote(source.excerpt) });
    }
  }
  return { sources, citations };
}

export function toSiteProduct(
  product: StoredProduct,
  definitions: ReadonlyMap<string, ParameterDefinition>,
  images: readonly SiteImage[],
): SiteProduct {
  const specs: Record<string, SiteSpec> = {};
  for (const [key, fact] of Object.entries(product.facts)) specs[key] = toSiteSpec(fact, definitions.get(key));
  const { sources, citations } = groupSources(product.facts);
  return {
    slug: product.slug,
    brand: product.brand,
    model: product.model,
    aliases: product.aliases,
    availability: product.availability,
    officialUrl: product.officialUrl,
    image: images[0] ?? null,
    gallery: images,
    specs,
    sources,
    citations,
    disputed: product.unresolvedFacts.map((fact) => fact.key).sort(),
    relations:
      product.relations === null
        ? null
        : {
            series: product.relations.series,
            family: product.relations.family,
            previousSlug: product.relations.previousSlug,
            variantSlugs: [...product.relations.variantSlugs],
          },
  };
}
