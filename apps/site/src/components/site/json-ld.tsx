/** 给搜索引擎看的结构化数据（功能 12.5）。内容里的尖括号转义，防止提前结束脚本标签。 */
export function JsonLd({ data }: { data: object }) {
  const json = JSON.stringify({ "@context": "https://schema.org", ...data }).replace(/</g, "\\u003c");
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: json }} />;
}
