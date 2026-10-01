import path from "node:path";
import { formatIssue, InputError, parseFactsPatch, type FactsPatch, type StoredProduct } from "@wiki-forge/catalog";
import { openCatalog, type FactsAddResult } from "@wiki-forge/storage";
import { errorMessage, readJsonFile, type SiteContext } from "../site-config.js";

// 给已入库的产品补参数：交一份 kind 是 facts 的文件，只写要补的参数（写法和产品资料里的 facts 一样），
// 不动图片、来源和别的参数。已经有这个参数（或者它正在「说法不一」里）的默认不动，--replace 才覆盖；
// --dry-run 只看会补什么，不写主库。

export interface FactsLine {
  readonly file: string;
  readonly status: "saved" | "preview" | "failed";
  readonly message: string;
}

export interface FactsOptions {
  readonly replace: boolean;
  readonly dryRun: boolean;
}

/** 不写主库，按现有的产品算出补参数会是什么结果，规则和 addFacts 一致。 */
export function previewFacts(
  products: readonly StoredProduct[],
  patches: readonly FactsPatch[],
  replace: boolean,
): FactsAddResult[] {
  const bySlug = new Map(products.map((product) => [product.slug, product]));
  return patches.map((patch) => {
    const product = bySlug.get(patch.slug);
    if (product === undefined) {
      return { slug: patch.slug, added: [], replaced: [], kept: [], error: `主库里没有 ${patch.slug}` };
    }
    const added: string[] = [];
    const replaced: string[] = [];
    const kept: string[] = [];
    for (const key of Object.keys(patch.facts)) {
      const present = Object.hasOwn(product.facts, key) || product.unresolvedFacts.some((fact) => fact.key === key);
      if (!present) added.push(key);
      else if (replace) replaced.push(key);
      else kept.push(key);
    }
    return { slug: patch.slug, added, replaced, kept };
  });
}

function formatResults(label: string, file: string, results: readonly FactsAddResult[]): string {
  const sum = (pick: (result: FactsAddResult) => readonly string[]) =>
    results.reduce((total, result) => total + pick(result).length, 0);
  const lines = [
    `${label}  ${file}：${String(results.length)} 款，补上 ${String(sum((r) => r.added))} 个参数，覆盖 ${String(sum((r) => r.replaced))} 个，已有没动 ${String(sum((r) => r.kept))} 个`,
  ];
  for (const result of results) {
    if (result.error !== undefined) {
      lines.push(`  ! ${result.slug}：${result.error}`);
      continue;
    }
    const parts = [
      result.added.length > 0 ? `补上 ${result.added.join("、")}` : "",
      result.replaced.length > 0 ? `覆盖 ${result.replaced.join("、")}` : "",
      result.kept.length > 0 ? `已有没动 ${result.kept.join("、")}` : "",
    ].filter((part) => part !== "");
    lines.push(`  - ${result.slug}：${parts.join("；")}`);
  }
  return lines.join("\n");
}

export function runFacts(site: SiteContext, files: readonly string[], options: FactsOptions): FactsLine[] {
  const lines: FactsLine[] = [];
  const store = openCatalog(site.databasePath, site.siteId, options.dryRun ? { readonly: true } : undefined);
  try {
    for (const file of files) {
      const shown = path.relative(site.projectRoot, file);
      let patches: FactsPatch[];
      try {
        patches = parseFactsPatch(readJsonFile(file), site.category);
      } catch (error) {
        const detail =
          error instanceof InputError
            ? error.issues.map((issue) => `  ${formatIssue(issue)}`).join("\n")
            : `  ${errorMessage(error)}`;
        lines.push({ file, status: "failed", message: `不合格  ${shown}\n${detail}` });
        continue;
      }
      if (options.dryRun) {
        const results = previewFacts(store.readProducts(), patches, options.replace);
        lines.push({ file, status: "preview", message: formatResults("预览", shown, results) });
        continue;
      }
      const results = store.addFacts(patches, site.category, options.replace);
      const failed = results.some((result) => result.error !== undefined);
      lines.push({ file, status: failed ? "failed" : "saved", message: formatResults("已补", shown, results) });
    }
  } finally {
    store.close();
  }
  return lines;
}
