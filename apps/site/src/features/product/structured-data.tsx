import { JsonLd } from "@/components/site/json-ld";
import { brandHref } from "@/lib/catalog/brands";
import { displayInline } from "@/lib/catalog/display";
import { paramName } from "@/lib/catalog/parameters";
import type { GeneratedAnswer } from "@/lib/catalog/questions";
import { productHref } from "@/lib/catalog/specs";
import type { Product } from "@/lib/catalog/types";
import type { I18n } from "@/lib/i18n/translator";

/**
 * 给搜索引擎看的结构化数据（功能 12.5）：产品和参数、面包屑、问答。
 * 站点正式域名定下来之前先用相对地址。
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
  const properties = i18n.site.params.flatMap((def) => {
    const value = displayInline(i18n, def.key, product.specs[def.key]);
    return value === null ? [] : [{ "@type": "PropertyValue", name: paramName(i18n, def.key), value }];
  });
  const graph: object[] = [
    {
      "@type": "Product",
      name,
      brand: { "@type": "Brand", name: product.brand },
      ...(product.image ? { image: product.image.src } : {}),
      url: productHref(i18n, product),
      additionalProperty: properties,
    },
    {
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: i18n.t("nav.products"), item: i18n.path("/") },
        { "@type": "ListItem", position: 2, name: product.brand, item: brandHref(i18n, product.brand) },
        { "@type": "ListItem", position: 3, name: product.model },
      ],
    },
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
