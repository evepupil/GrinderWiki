import { allowsEastAsianText, hasEastAsianText } from "./language.js";
import { factSourceKinds, storedFactIssues } from "./schema/product.js";
import type { CategoryDefinition, ParameterDefinition, StoredProduct } from "./types.js";

// 上网站前的数据检查（功能 18.3）：必填参数、有来源的参数够不够多、有没有图，
// 以及参数值和图片说明是不是网站默认语言的文字（英语站不能露出中文、日文，原文放在引用里）。
// 不合格的产品留在主库里，导出网站数据时跳过，并把原因列给主会话去补。

export function publicationIssues(
  product: StoredProduct,
  category: CategoryDefinition,
  defaultLocale: string,
): string[] {
  const issues: string[] = [];
  const definitions = new Map(category.parameters.map((definition) => [definition.key, definition]));
  const sourceKinds = factSourceKinds(category);
  const unresolved = new Set(product.unresolvedFacts.map((fact) => fact.key));
  const confirmed = new Set<string>();

  for (const [key, fact] of Object.entries(product.facts)) {
    const definition = definitions.get(key);
    if (definition === undefined) {
      issues.push(`${key}：品类定义里已经没有这个参数`);
      continue;
    }
    const factIssues = storedFactIssues(fact, definition, sourceKinds);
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
  if (product.marketEvidence === null && category.requireMarketEvidence !== false) {
    issues.push("还没有证明这款买得到的来源");
  }
  if (!allowsEastAsianText(defaultLocale)) issues.push(...languageIssues(product, definitions));
  return issues;
}

/** 文字参数的值和图片说明要用网站默认语言写；网址、国家代码不算。 */
function languageIssues(product: StoredProduct, definitions: ReadonlyMap<string, ParameterDefinition>): string[] {
  const issues: string[] = [];
  for (const [key, fact] of Object.entries(product.facts)) {
    const definition = definitions.get(key);
    if (definition?.type !== "text" || definition.format !== undefined) continue;
    if (typeof fact.value === "string" && hasEastAsianText(fact.value)) {
      issues.push(`${key}：参数值「${fact.value}」要用网站默认语言写，原文放在引用里`);
    }
  }
  product.images.forEach((image, index) => {
    if (hasEastAsianText(image.alt)) {
      issues.push(`第 ${String(index + 1)} 张图的说明「${image.alt}」要用网站默认语言写`);
    }
  });
  return issues;
}

export function isPublishable(product: StoredProduct, category: CategoryDefinition, defaultLocale: string): boolean {
  return publicationIssues(product, category, defaultLocale).length === 0;
}
