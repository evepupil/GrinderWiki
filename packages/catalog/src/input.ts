import { InputError } from "./issues.js";
import { parseBrandList, parseLogoList, parseModelList } from "./schema/lists.js";
import { parseProduct } from "./schema/product.js";
import type { BrandList, BrandLogoList, CategoryDefinition, ModelList, ProductInput } from "./types.js";

// 苦工交来的文件按最外层的 kind 分四种：product 一款产品、brands 品牌清单、models 型号清单、logos 品牌标志图。

export type InputFile =
  | { readonly kind: "product"; readonly product: ProductInput }
  | { readonly kind: "brands"; readonly list: BrandList }
  | { readonly kind: "models"; readonly list: ModelList }
  | { readonly kind: "logos"; readonly list: BrandLogoList };

export function parseInputFile(input: unknown, category: CategoryDefinition): InputFile {
  const kind = typeof input === "object" && input !== null && "kind" in input ? input.kind : undefined;
  switch (kind) {
    case "product":
      return { kind, product: parseProduct(input, category) };
    case "brands":
      return { kind, list: parseBrandList(input, category) };
    case "models":
      return { kind, list: parseModelList(input) };
    case "logos":
      return { kind, list: parseLogoList(input) };
    default:
      throw new InputError([{ path: "kind", message: "文件最外层要写 kind：product、brands、models 或 logos" }]);
  }
}
