import { productHref, productName } from "@/lib/catalog/specs";
import { productSubtitle, summaryLine } from "@/lib/catalog/summary";
import type { Product } from "@/lib/catalog/types";
import { absoluteUrl } from "@/lib/i18n/paths";
import type { I18n } from "@/lib/i18n/translator";
import { datasetPaths } from "./dataset";
import { productJsonPath, productMarkdown, productMarkdownPath } from "./product-files";

// 写给 AI 看的网站说明（功能 12.7，按 llmstxt.org 的写法）：/llms.txt 是一页目录——站名、一句话、
// 数据怎么来，主要页面和每款产品的链接；/llms-full.txt 在同样的开头后面接上全部产品的纯文字版，
// AI 一次就能读完。用默认语言写，网址都带正式域名。

/** 开头：站名、一句话摘要、数据从哪来，和主要页面的链接。 */
function header(i18n: I18n, productCount: number, brandCount: number): string[] {
  const config = i18n.site.config;
  const page = (label: string, path: string, note?: string) =>
    `- [${label}](${absoluteUrl(config, i18n.path(path))})${note === undefined ? "" : `: ${note}`}`;
  return [
    `# ${config.name}`,
    "",
    `> ${i18n.t("meta.home.description")}`,
    "",
    i18n.t("about.intro", { products: productCount, brands: brandCount }),
    "",
    i18n.t("about.sources"),
    "",
    `## ${i18n.t("llms.pages")}`,
    "",
    page(i18n.t("nav.allProducts"), "/"),
    page(i18n.t("nav.brands"), "/brands/", i18n.t("meta.brands.description")),
    page(i18n.t("nav.rankings"), "/rankings/", i18n.t("meta.rankings.description")),
    page(i18n.t("nav.glossary"), "/glossary/", i18n.t("meta.glossary.description")),
    page(i18n.t("nav.about"), "/about/", i18n.t("meta.about.description")),
    page(i18n.t("nav.data"), "/data/", i18n.t("meta.data.description")),
  ];
}

function productLine(i18n: I18n, product: Product): string {
  const config = i18n.site.config;
  const page = absoluteUrl(config, productHref(i18n, product));
  const markdown = absoluteUrl(config, productMarkdownPath(product));
  const json = absoluteUrl(config, productJsonPath(product));
  const facts = [productSubtitle(i18n, product), summaryLine(i18n, product)].filter((part) => part !== "");
  return `- [${productName(product)}](${page}): ${facts.join(" · ")} ([Markdown](${markdown}), [JSON](${json}))`;
}

/** 整库下载的三个文件，列在 Optional 里：表格给能打开表格的工具，JSON 给程序。 */
function datasetLines(i18n: I18n): string[] {
  const config = i18n.site.config;
  const paths = datasetPaths(config);
  const file = (name: string, text: string, path: string) =>
    `- [${i18n.t(name)}](${absoluteUrl(config, path)}): ${i18n.t(text)}`;
  return [
    file("data.specsName", "data.specsText", paths.specsCsv),
    file("data.sourcesName", "data.sourcesText", paths.sourcesCsv),
    file("data.jsonName", "data.jsonText", paths.json),
  ];
}

export function llmsTxt(i18n: I18n, products: readonly Product[], brandCount: number): string {
  const lines = [
    ...header(i18n, products.length, brandCount),
    "",
    `## ${i18n.t("nav.products")}`,
    "",
    ...products.map((product) => productLine(i18n, product)),
    "",
    // llmstxt.org 的约定：叫 Optional 的一节放可以跳过的长内容。
    "## Optional",
    "",
    `- [llms-full.txt](${absoluteUrl(i18n.site.config, "/llms-full.txt")}): ${i18n.t("llms.fullCatalog")}`,
    ...datasetLines(i18n),
  ];
  return `${lines.join("\n")}\n`;
}

/** 产品的纯文字版放进全文时标题整体降一级：产品名二级，参数、问答、来源三级，参数分组四级。 */
export function demoteHeadings(markdown: string): string {
  return markdown.replace(/^(#{1,5}) /gm, "#$1 ");
}

export function llmsFullTxt(i18n: I18n, products: readonly Product[], brandCount: number): string {
  const parts = [
    header(i18n, products.length, brandCount).join("\n"),
    ...products.map((product) => demoteHeadings(productMarkdown(i18n, product)).trimEnd()),
  ];
  return `${parts.join("\n\n---\n\n")}\n`;
}
