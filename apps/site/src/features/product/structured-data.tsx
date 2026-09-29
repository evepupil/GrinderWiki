import { brandHref } from "@/lib/catalog/brands";
import { displayInline } from "@/lib/catalog/display";
import { PARAMETERS } from "@/lib/catalog/parameters";
import type { GeneratedAnswer } from "@/lib/catalog/questions";
import type { Product } from "@/lib/catalog/types";

/**
 * 给搜索引擎看的结构化数据（功能 12.5）：产品和参数、面包屑、问答。
 * 站点正式域名定下来之前先用相对地址。
 */
export function ProductStructuredData({
  product,
  name,
  answers,
}: {
  product: Product;
  name: string;
  answers: readonly GeneratedAnswer[];
}) {
  const properties = PARAMETERS.flatMap((def) => {
    const value = displayInline(def, product.specs[def.key]);
    return value === null ? [] : [{ "@type": "PropertyValue", name: def.label, value }];
  });
  const graph: object[] = [
    {
      "@type": "Product",
      name,
      brand: { "@type": "Brand", name: product.brand },
      ...(product.image ? { image: product.image.src } : {}),
      url: `/grinders/${product.slug}/`,
      additionalProperty: properties,
    },
    {
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Grinders", item: "/" },
        { "@type": "ListItem", position: 2, name: product.brand, item: brandHref(product.brand) },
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
  const json = JSON.stringify({ "@context": "https://schema.org", "@graph": graph }).replace(/</g, "\\u003c");
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: json }} />;
}
