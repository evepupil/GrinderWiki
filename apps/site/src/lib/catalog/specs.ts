import type { I18n } from "@/lib/i18n/translator";
import type { NumericRange, Product } from "./types";

/** 取选项类参数的值，例如磨豆机类型、磨盘形状；没有或类型不符时返回 undefined。 */
export function enumValue(product: Product, key: string): string | undefined {
  const spec = product.specs[key];
  return spec?.kind === "enum" ? spec.value : undefined;
}

/** 取数值类参数的区间：单个数值看成两端相同的区间，原厂给的范围保留两端。 */
export function numericSpan(product: Product, key: string): NumericRange | undefined {
  const spec = product.specs[key];
  if (spec?.kind === "number") return { min: spec.value, max: spec.value };
  if (spec?.kind === "range") return { min: spec.min, max: spec.max };
  return undefined;
}

export function booleanValue(product: Product, key: string): boolean | undefined {
  const spec = product.specs[key];
  return spec?.kind === "boolean" ? spec.value : undefined;
}

export function listValue(product: Product, key: string): string[] {
  const spec = product.specs[key];
  return spec?.kind === "multiselect" ? spec.value : [];
}

/** 产品页网址，例如 /specs/niche-duo/、德语 /de/specs/niche-duo/。 */
export function productHref(i18n: I18n, product: Pick<Product, "slug">): string {
  return i18n.path(`/specs/${product.slug}/`);
}

/** 完整名称：型号里已经带品牌名的（例如 Niche Duo）不再重复品牌。 */
export function productName(product: Pick<Product, "brand" | "model">): string {
  return product.model.toLowerCase().startsWith(product.brand.toLowerCase())
    ? product.model
    : `${product.brand} ${product.model}`;
}
