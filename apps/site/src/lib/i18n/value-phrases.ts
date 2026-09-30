import type { MessageTree } from "@/lib/site/schema";

// 数据里的原话（材质、档位说明……）：页面上哪些值要按语言找译文，译文表里还缺哪些。
// 「哪些值走译文表」的判断只在这里写一处：页面取译文（catalog/display.ts）、翻译的人查漏
// （scripts/check-translations.ts）、派翻译活的工具列清单，三处用同一个判断，不会各说各的。

/** 文字类参数没写展示方式时怎么显示：国家按国家名、网址原样，其余是普通文字。 */
export function defaultTextDisplay(format: string | undefined): "country" | "url" | "text" {
  return format === "country" ? "country" : format === "url" ? "url" : "text";
}

/** 这种展示方式下，文字值是厂家原话，要按语言找译文（国家有国家名，网址不用翻）。 */
export function isPhraseDisplay(display: string): boolean {
  return display === "text";
}

/** 只用到参数值的产品信息，网站读到的产品和导出的产品数据都满足。 */
export interface PhraseProduct {
  readonly specs: Readonly<Record<string, { readonly kind: string; readonly value?: unknown }>>;
}

export interface ValuePhrase {
  /** 原话，一字不改，也是译文表的键。 */
  value: string;
  /** 用到这句原话的参数里按字母排最前的一个，派活时给翻译的人当上下文。 */
  parameter: string;
  /** 用到这句原话的产品款数。 */
  products: number;
}

/**
 * 全部产品里要翻译的原话：文字类参数、展示方式是普通文字的值。
 * 同一句原话出现在几个参数里只算一条（译文表按原话取，不分参数），按参数键、原话排序。
 */
export function collectValuePhrases(
  products: readonly PhraseProduct[],
  isPhraseParameter: (parameter: string) => boolean,
): ValuePhrase[] {
  const byValue = new Map<string, ValuePhrase>();
  for (const product of products) {
    const seen = new Set<string>();
    for (const [parameter, spec] of Object.entries(product.specs)) {
      if (spec.kind !== "text" || typeof spec.value !== "string" || !isPhraseParameter(parameter)) continue;
      const value = spec.value;
      if (seen.has(value)) continue;
      seen.add(value);
      const known = byValue.get(value);
      if (known === undefined) {
        byValue.set(value, { value, parameter, products: 1 });
      } else {
        known.products += 1;
        if (compareText(parameter, known.parameter) < 0) known.parameter = parameter;
      }
    }
  }
  return [...byValue.values()].sort((a, b) => compareText(a.parameter, b.parameter) || compareText(a.value, b.value));
}

/** 原话对照表（语言文字里的 values 组）里还没有译文的原话；空着的译文也算没译。 */
export function missingValuePhrases(phrases: readonly ValuePhrase[], translated: unknown): ValuePhrase[] {
  const table = isTree(translated) ? translated : {};
  return phrases.filter((phrase) => !hasText(table[phrase.value]));
}

/**
 * 数据里出现的国家，这种语言的「国家名在句子里的写法」表里还没写的。
 * 这张表是可选的：没写表的语言直接用系统自带的国家名，不算漏；写了表的语言（例如德语、法语要带介词和冠词）
 * 漏掉的国家会退回系统国家名，语法可能不对。
 */
export function missingCountryCodes(codes: Iterable<string>, inSentence: unknown): string[] {
  if (!isTree(inSentence) || Object.keys(inSentence).length === 0) return [];
  return [...new Set(codes)].filter((code) => !hasText(inSentence[code])).sort(compareText);
}

function isTree(value: unknown): value is MessageTree {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function hasText(value: unknown): boolean {
  return typeof value === "string" && value.trim() !== "";
}

/** 按字符编码排序，不受语言和系统设置影响，输出每次一样。 */
function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
