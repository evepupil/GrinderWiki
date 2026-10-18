import { z } from "zod";
import { InputError, issuesFromZod, type InputIssue } from "../issues.js";
import type { CategoryDefinition, ProductFact } from "../types.js";
import { slugSchema } from "./primitives.js";
import { factSourceKinds, normalizeFact, rawFactSchema } from "./product.js";

// 给已入库的产品补参数的文件（kind: "facts"）：品类定义新加了参数，或者某些款原来没找到的参数这次找到了，
// 不用整份重交产品资料，只交要补的参数。每个参数的写法、单位换算、来源要求和产品资料里的 facts 完全一样。

const rawPatchSchema = z
  .object({
    kind: z.literal("facts"),
    products: z
      .array(z.object({ slug: slugSchema, facts: z.record(z.string(), rawFactSchema) }).strict())
      .min(1, { message: "至少要有一款产品" }),
  })
  .strict();

/** 一款产品要补的参数，值已换算成品类定义的规范单位。 */
export interface FactsPatch {
  readonly slug: string;
  readonly facts: Readonly<Record<string, ProductFact>>;
}

/** 检查补参数文件；不合格时抛出带全部问题的 InputError。 */
export function parseFactsPatch(input: unknown, category: CategoryDefinition): FactsPatch[] {
  const parsed = rawPatchSchema.safeParse(input);
  if (!parsed.success) throw new InputError(issuesFromZod(parsed.error));
  const definitions = new Map(category.parameters.map((definition) => [definition.key, definition]));
  const sourceKinds = factSourceKinds(category);
  const issues: InputIssue[] = [];
  const seen = new Set<string>();
  const patches = parsed.data.products.map((product, index) => {
    const base = `products.${String(index)}`;
    if (seen.has(product.slug)) issues.push({ path: `${base}.slug`, message: "同一款产品重复出现" });
    seen.add(product.slug);
    if (Object.keys(product.facts).length === 0) issues.push({ path: `${base}.facts`, message: "没有要补的参数" });
    const facts: Record<string, ProductFact> = {};
    for (const [key, fact] of Object.entries(product.facts)) {
      const definition = definitions.get(key);
      if (definition === undefined) {
        issues.push({ path: `${base}.facts.${key}`, message: "品类定义里没有这个参数" });
        continue;
      }
      const normalized = normalizeFact(fact, definition, `${base}.facts.${key}`, issues, sourceKinds);
      if (normalized !== null) facts[key] = normalized;
    }
    return { slug: product.slug, facts };
  });
  if (issues.length > 0) throw new InputError(issues);
  return patches;
}
