import { storedFactIssues } from "./schema/product.js";
import type { CategoryDefinition, StoredProduct } from "./types.js";

// 上网站前的数据检查（功能 18.3）：必填参数、有来源的参数够不够多、有没有图。
// 不合格的产品留在主库里，导出网站数据时跳过，并把原因列给主会话去补。

export function publicationIssues(product: StoredProduct, category: CategoryDefinition): string[] {
  const issues: string[] = [];
  const definitions = new Map(category.parameters.map((definition) => [definition.key, definition]));
  const unresolved = new Set(product.unresolvedFacts.map((fact) => fact.key));
  const confirmed = new Set<string>();

  for (const [key, fact] of Object.entries(product.facts)) {
    const definition = definitions.get(key);
    if (definition === undefined) {
      issues.push(`${key}：品类定义里已经没有这个参数`);
      continue;
    }
    const factIssues = storedFactIssues(fact, definition);
    issues.push(...factIssues.map((message) => `${key}：${message}`));
    if (factIssues.length === 0 && fact.sources.length > 0 && !unresolved.has(key)) confirmed.add(key);
  }

  for (const key of category.requiredFields) {
    if (!confirmed.has(key)) issues.push(`${key}：必填参数还没有确定的值`);
  }
  if (confirmed.size < category.minimumFacts) {
    issues.push(`有来源的参数只有 ${String(confirmed.size)} 个，至少要 ${String(category.minimumFacts)} 个`);
  }
  if (product.images.length === 0) issues.push("还没有产品图");
  return issues;
}

export function isPublishable(product: StoredProduct, category: CategoryDefinition): boolean {
  return publicationIssues(product, category).length === 0;
}
