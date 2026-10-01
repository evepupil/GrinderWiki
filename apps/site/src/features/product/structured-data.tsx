import { JsonLd } from "@/components/site/json-ld";
import { brandHref } from "@/lib/catalog/brands";
import { displayInline } from "@/lib/catalog/display";
import { productImages } from "@/lib/catalog/gallery";
import { paramName } from "@/lib/catalog/parameters";
import type { GeneratedAnswer } from "@/lib/catalog/questions";
import { productCheckedAt } from "@/lib/catalog/sources";
import { productHref } from "@/lib/catalog/specs";
import { productSubtitle, summaryLine } from "@/lib/catalog/summary";
import type { Product } from "@/lib/catalog/types";
import type { I18n } from "@/lib/i18n/translator";
import { breadcrumbList, ldUrl, websiteId } from "@/lib/publish/structured-data";

/**
 * 给搜索引擎和 AI 看的结构化数据（功能 12.5）：这一页（数据最近核对的日期）、产品和参数、面包屑、问答。
 * 网址都是带正式域名的完整网址；官方建议零售价只是一项参数、不是报价，所以不写价格；也没有评分。
 */
export function ProductStructuredData({
  i18n,
  product,
  name,
  answers,
}: {
  i18n: I18n;
  product: Product;
  name: string;
  answers: readonly GeneratedAnswer[];
}) {
  const url = ldUrl(i18n, productHref(i18n, product));
  const checkedAt = productCheckedAt(product);
  const images = productImages(product);
  const properties = i18n.site.params.flatMap((def) => {
    const value = displayInline(i18n, def.key, product.specs[def.key]);
    return value === null ? [] : [{ "@type": "PropertyValue", name: paramName(i18n, def.key), value }];
  });
  const graph: object[] = [
    {
      "@type": "ItemPage",
      "@id": url,
      url,
      name,
      inLanguage: i18n.locale.tag,
      isPartOf: { "@id": websiteId(i18n) },
      mainEntity: { "@id": `${url}#product` },
      ...(checkedAt === null ? {} : { dateModified: checkedAt }),
    },
    {
      "@type": "Product",
      "@id": `${url}#product`,
      name,
      brand: { "@type": "Brand", name: product.brand },
      description: `${productSubtitle(i18n, product)}: ${summaryLine(i18n, product)}`,
      ...(images.length > 0 ? { image: images.map((image) => ldUrl(i18n, image.src)) } : {}),
      url,
      additionalProperty: properties,
    },
    breadcrumbList(i18n, [
      { name: i18n.t("nav.products"), path: i18n.path("/") },
      { name: product.brand, path: brandHref(i18n, product.brand) },
      { name: product.model },
    ]),
  ];
  if (answers.length > 0) {
    graph.push({
      "@type": "FAQPage",
      mainEntity: answers.map((item) => ({
        "@type": "Question",
        name: item.question,
        acceptedAnswer: { "@type": "Answer", text: item.answer },
      })),
    });
  }
  return <JsonLd data={{ "@graph": graph }} />;
}
