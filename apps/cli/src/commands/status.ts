import { publicationIssues, type CategoryDefinition, type StoredProduct } from "@wiki-forge/catalog";
import { openCatalog, type StoredBrand } from "@wiki-forge/storage";
import type { SiteContext } from "../site-config.js";

// 按品牌看主库现状：几款、几款能上网站、几款有说法不一的参数、不能上网站的原因。
// 平时输出 Markdown，主会话直接抄进数据进度文档；--format json 输出同样的内容给工具用（例如收数据的对账）。

export interface BrandStatus {
  readonly name: string;
  readonly country: string | null;
  readonly website: string | null;
  readonly total: number;
  readonly publishable: number;
  readonly withConflicts: number;
  /** 标志图：logo、图标都有、只有一种或都没有。 */
  readonly marks: string;
  /** 主库里这个品牌的全部型号标识，给工具对账用。 */
  readonly slugs: readonly string[];
  readonly blocked: readonly { readonly slug: string; readonly reasons: readonly string[] }[];
}

export interface CatalogStatus {
  readonly total: number;
  readonly publishable: number;
  readonly brands: readonly BrandStatus[];
}

export function summarizeCatalog(
  products: readonly StoredProduct[],
  brands: readonly StoredBrand[],
  category: CategoryDefinition,
  defaultLocale: string,
): CatalogStatus {
  const byBrand = new Map<string, StoredProduct[]>();
  for (const product of products) byBrand.set(product.brand, [...(byBrand.get(product.brand) ?? []), product]);
  const brandInfo = new Map(brands.map((brand) => [brand.name, brand]));
  const names = [...new Set([...brands.map((brand) => brand.name), ...byBrand.keys()])].sort((a, b) =>
    a.localeCompare(b),
  );

  const statuses = names.map((name): BrandStatus => {
    const list = byBrand.get(name) ?? [];
    const blocked = list.flatMap((product) => {
      const reasons = publicationIssues(product, category, defaultLocale);
      return reasons.length === 0 ? [] : [{ slug: product.slug, reasons }];
    });
    const info = brandInfo.get(name);
    return {
      name,
      country: info?.country ?? null,
      website: info?.website ?? null,
      total: list.length,
      publishable: list.length - blocked.length,
      withConflicts: list.filter((product) => product.unresolvedFacts.length > 0).length,
      marks: [info?.logo ? "logo" : null, info?.icon ? "图标" : null].filter((mark) => mark !== null).join("+") || "—",
      slugs: list.map((product) => product.slug).sort(),
      blocked,
    };
  });

  return {
    total: products.length,
    publishable: statuses.reduce((sum, brand) => sum + brand.publishable, 0),
    brands: statuses,
  };
}

export function formatStatus(status: CatalogStatus): string {
  const lines = [
    `主库 ${String(status.total)} 款，能上网站 ${String(status.publishable)} 款，品牌 ${String(status.brands.length)} 个。`,
    "",
    "| 品牌 | 国家 | 官网 | 标志 | 主库里 | 能上网站 | 有说法不一 |",
    "|---|---|---|---|---:|---:|---:|",
    ...status.brands.map(
      (brand) =>
        `| ${brand.name} | ${brand.country ?? "—"} | ${brand.website ?? "—"} | ${brand.marks} | ${String(brand.total)} | ${String(brand.publishable)} | ${String(brand.withConflicts)} |`,
    ),
  ];
  const blocked = status.brands.flatMap((brand) => brand.blocked);
  if (blocked.length > 0) {
    lines.push("", "还不能上网站的：", ...blocked.map((product) => `- ${product.slug}：${product.reasons.join("；")}`));
  }
  return lines.join("\n");
}

export function runStatus(site: SiteContext): CatalogStatus {
  const store = openCatalog(site.databasePath, site.siteId);
  try {
    return summarizeCatalog(store.readProducts(), store.readBrands(), site.category, site.site.defaultLocale);
  } finally {
    store.close();
  }
}
