import { brandHref } from "@/lib/catalog/brands";
import { displayInline } from "@/lib/catalog/display";
import { productImages } from "@/lib/catalog/gallery";
import { displayOrder, paramName, specGroupsFor } from "@/lib/catalog/parameters";
import { productQuestions } from "@/lib/catalog/questions";
import { numberSources, productCheckedAt, sourceMeta } from "@/lib/catalog/sources";
import { productHref, productName } from "@/lib/catalog/specs";
import { checkedSentence, productOverview, productSubtitle, summaryLine } from "@/lib/catalog/summary";
import type { Product } from "@/lib/catalog/types";
import { keysInState } from "@/lib/catalog/value-status";
import { absoluteUrl } from "@/lib/i18n/paths";
import type { I18n } from "@/lib/i18n/translator";

// 每款产品给程序和 AI 读的两份文件（功能 12.8，GEO）：和产品页同一批数据、同一套来源编号，
// JSON 放原始数值和单位，Markdown 是能直接读的纯文字版。只用默认语言写。
// 放在产品页旁边：/specs/<型号>.json、/specs/<型号>.md，产品页的页头用 alternate 链接指过来。

export const PRODUCT_FILE_FORMAT = 1;

export function productJsonPath(product: Pick<Product, "slug">): string {
  return `/specs/${product.slug}.json`;
}

export function productMarkdownPath(product: Pick<Product, "slug">): string {
  return `/specs/${product.slug}.md`;
}

/** 这款产品参数表里没有值的参数，按状态分开列：厂家没公布的、来源说法不一先不显示的（用不上的参数不列）。 */
function missingParams(i18n: I18n, product: Product): { notPublished: string[]; disputed: string[] } {
  const shown = specGroupsFor(i18n, product).flatMap((group) => group.params.map((def) => def.key));
  return {
    notPublished: keysInState(i18n.site, product, shown, "notPublished"),
    disputed: keysInState(i18n.site, product, shown, "disputed"),
  };
}

export function productJson(i18n: I18n, product: Product): object {
  const config = i18n.site.config;
  const numbering = numberSources(product, displayOrder(i18n.site));
  const missing = missingParams(i18n, product);
  const specs = i18n.site.params.flatMap((def) => {
    const spec = product.specs[def.key];
    const text = displayInline(i18n, def.key, spec);
    if (spec === undefined || text === null) return [];
    const { kind, ...value } = spec;
    return [
      {
        key: def.key,
        name: paramName(i18n, def.key),
        kind,
        ...value,
        ...(def.unit !== null && (kind === "number" || kind === "range") ? { unit: def.unit } : {}),
        text,
        sources: numbering.marksFor(def.key).map((mark) => mark.number),
      },
    ];
  });
  return {
    formatVersion: PRODUCT_FILE_FORMAT,
    site: config.name,
    url: absoluteUrl(config, productHref(i18n, product)),
    name: productName(product),
    brand: product.brand,
    model: product.model,
    aliases: product.aliases,
    availability: product.availability,
    officialUrl: product.officialUrl,
    image: product.image === null ? null : absoluteUrl(config, product.image.src),
    images: productImages(product).map((image) => absoluteUrl(config, image.src)),
    checkedAt: productCheckedAt(product),
    specs,
    notPublished: missing.notPublished.map((key) => ({ key, name: paramName(i18n, key) })),
    disputed: missing.disputed.map((key) => ({ key, name: paramName(i18n, key) })),
    sources: numbering.sources.map((source) => ({
      id: source.number,
      url: source.url,
      title: source.title,
      kind: source.kind,
      retrievedAt: source.retrievedAt,
    })),
  };
}

/** Markdown 里的文字：把会被当成格式的符号转义掉。 */
function md(text: string): string {
  return text.replace(/([\\`*_[\]|<>])/g, "\\$1");
}

export function productMarkdown(i18n: I18n, product: Product): string {
  const config = i18n.site.config;
  const numbering = numberSources(product, displayOrder(i18n.site));
  const checked = checkedSentence(i18n, product);
  const lines = [
    `# ${md(productName(product))}`,
    "",
    `${md(productSubtitle(i18n, product))}: ${md(summaryLine(i18n, product))}`,
    "",
    md(productOverview(i18n, product)),
    ...(checked === null ? [] : ["", md(checked)]),
    "",
    `- ${md(i18n.t("nav.brands"))}: [${md(product.brand)}](${absoluteUrl(config, brandHref(i18n, product.brand))})`,
    `- ${md(i18n.t("product.officialPage"))}: <${product.officialUrl}>`,
    `- ${md(config.name)}: <${absoluteUrl(config, productHref(i18n, product))}>`,
  ];
  lines.push("", `## ${md(i18n.t("product.specifications"))}`);
  for (const group of specGroupsFor(i18n, product)) {
    const rows = group.params.flatMap((def) => {
      const value = displayInline(i18n, def.key, product.specs[def.key]);
      if (value === null) return [];
      const marks = numbering.marksFor(def.key).map((mark) => `[${String(mark.number)}]`);
      return [`- ${md(paramName(i18n, def.key))}: ${md(value)}${marks.length > 0 ? ` ${marks.join("")}` : ""}`];
    });
    if (rows.length > 0) lines.push("", `### ${md(group.label)}`, "", ...rows);
  }
  const missing = missingParams(i18n, product);
  const names = (keys: readonly string[]) =>
    keys.map((key) => md(paramName(i18n, key))).join(md(i18n.t("format.listSeparator")));
  if (missing.notPublished.length > 0) {
    lines.push("", `### ${md(i18n.t("product.notPublishedList"))}`, "", names(missing.notPublished));
  }
  if (missing.disputed.length > 0) {
    lines.push("", `### ${md(i18n.t("product.disputedList"))}`, "", names(missing.disputed));
  }
  const answers = productQuestions(i18n, product);
  if (answers.length > 0) {
    lines.push("", `## ${md(i18n.t("product.quickAnswers"))}`);
    for (const answer of answers) lines.push("", `**${md(answer.question)}**`, md(answer.answer));
  }
  if (numbering.sources.length > 0) {
    lines.push("", `## ${md(i18n.t("product.sources"))}`, "");
    for (const source of numbering.sources) {
      lines.push(`${String(source.number)}. [${md(source.title)}](${source.url}) — ${md(sourceMeta(i18n, source))}`);
    }
  }
  return `${lines.join("\n")}\n`;
}
