import type { Product, Spec } from "./types";

// 单元测试用的造数工具：只填测试关心的字段，其余给中性默认值。

export function makeProduct(fields: Partial<Product> & { slug: string }): Product {
  return {
    brand: "Acme",
    model: fields.slug,
    aliases: [],
    availability: "available",
    officialUrl: "https://example.com/grinder",
    image: null,
    gallery: [],
    specs: {},
    sources: [],
    citations: {},
    disputed: [],
    relations: null,
    brandCountry: null,
    ...fields,
  };
}

export const num = (value: number): Spec => ({ kind: "number", value });
export const range = (min: number, max: number): Spec => ({ kind: "range", min, max });
export const choice = (value: string): Spec => ({ kind: "enum", value });
export const flag = (value: boolean): Spec => ({ kind: "boolean", value });
export const list = (...value: string[]): Spec => ({ kind: "multiselect", value });
