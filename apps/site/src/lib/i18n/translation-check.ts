import { IntlMessageFormat } from "intl-messageformat";
import type { MessageTree } from "@/lib/site/schema";

// 翻译体检：把一种语言的文字和原文（默认语言）逐句对照。
// 出错（构建失败）：句式写坏了解析不了（包括选择句缺 other）、用了原文没有的变量或标签、原文没有的键。
// 只提醒：原文有、译文还没有的句子（网站上会先显示默认语言）。

/** 每句话都能用的变量，由翻译器自动填（见 translator.ts）。 */
const GLOBAL_VARIABLES = new Set(["site", "nounOne", "nounOther", "nounA", "nounTitle", "nounTitleOne"]);
/**
 * 这几组由各语言自己定，不和原文逐键对照：数据原话的对照表、国家放进句子里的写法（各语言要列的国家不同）、
 * 改写系统自带国家名的写法、单位符号（例如德语要多写一个 rpm）。
 */
const FREE_FORM = new Set(["values", "countries.inSentence", "countryNames", "units"]);

/** 这条路径是不是各语言自己定的那几组：不逐句对照原文，也不记来源（见 translation-sources.ts）。 */
export function isFreeForm(path: readonly string[]): boolean {
  return FREE_FORM.has(path.join("."));
}

// ICU 句式解析出来的元素种类（@formatjs/icu-messageformat-parser 的 TYPE）。
const ARGUMENT = 1;
const NUMBER = 2;
const DATE = 3;
const TIME = 4;
const SELECT = 5;
const PLURAL = 6;
const TAG = 8;

interface Element {
  type: number;
  value?: string;
  options?: Record<string, { value: Element[] }>;
  children?: Element[];
}

interface Shape {
  variables: Set<string>;
  tags: Set<string>;
  /** 选择句的变量 → 写了哪些选项。 */
  selects: Map<string, Set<string>>;
}

function shapeOf(elements: readonly Element[], shape: Shape = emptyShape()): Shape {
  for (const element of elements) {
    if (element.type === TAG) {
      shape.tags.add(element.value ?? "");
      shapeOf(element.children ?? [], shape);
      continue;
    }
    if ([ARGUMENT, NUMBER, DATE, TIME, SELECT, PLURAL].includes(element.type)) shape.variables.add(element.value ?? "");
    if (element.type === SELECT || element.type === PLURAL) {
      const options = element.options ?? {};
      if (element.type === SELECT) {
        const keys = shape.selects.get(element.value ?? "") ?? new Set<string>();
        Object.keys(options).forEach((key) => keys.add(key));
        shape.selects.set(element.value ?? "", keys);
      }
      Object.values(options).forEach((option) => shapeOf(option.value, shape));
    }
  }
  return shape;
}

function emptyShape(): Shape {
  return { variables: new Set(), tags: new Set(), selects: new Map() };
}

/** 解析器报错的代号换成人话。 */
const PARSE_ERRORS: Readonly<Record<string, string>> = {
  MISSING_OTHER_CLAUSE: "选择句、单复数句要有 other 一项",
  EXPECT_ARGUMENT_CLOSING_BRACE: "花括号没有配对",
  EMPTY_ARGUMENT: "花括号里是空的",
  MALFORMED_ARGUMENT: "花括号里的变量名写错了",
  UNCLOSED_TAG: "标签没有收尾",
  UNMATCHED_CLOSING_TAG: "收尾的标签对不上",
};

function parse(message: string, tag: string): Shape | string {
  try {
    return shapeOf(new IntlMessageFormat(message, tag).getAst() as unknown as Element[]);
  } catch (error) {
    const code = error instanceof Error ? error.message : String(error);
    return PARSE_ERRORS[code] ?? code;
  }
}

function isTree(value: unknown): value is MessageTree {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export interface TranslationReport {
  /** 必须改的问题。 */
  problems: string[];
  /** 还没翻的句子（键），用点连起来，给人看。 */
  missing: string[];
  /** 同一批句子的路径，一段一段分开：键本身带点（例如选项值 0.5-2）时，工具按它取原文才不会错。 */
  missingPaths: string[][];
}

/**
 * 对照一种语言的文字和原文；tag 是这种语言的语言标签。
 * known 是译文可以写的全部句子（默认就是原文）：站点的译文除了站点自己的句子，也可以改写模板里的任何一句，
 * 这时 known 传模板原文和站点原文合起来的那一份；漏翻只按 source 算。
 */
export function checkTranslation(
  source: MessageTree,
  translated: MessageTree,
  tag: string,
  known: MessageTree = source,
): TranslationReport {
  const report: TranslationReport = { problems: [], missing: [], missingPaths: [] };
  checkKeys(known, translated, [], tag, report);
  findMissing(source, translated, [], report);
  return report;
}

function checkKeys(
  source: MessageTree,
  translated: MessageTree,
  path: string[],
  tag: string,
  report: TranslationReport,
) {
  for (const [key, value] of Object.entries(translated)) {
    const at = [...path, key];
    const name = at.join(".");
    if (FREE_FORM.has(name)) continue;
    const original = source[key];
    if (original === undefined) {
      report.problems.push(`${name}：原文没有这个键（拼错了，或者原文已经删掉）`);
      continue;
    }
    if (isTree(original)) {
      if (!isTree(value)) report.problems.push(`${name}：原文是一组句子，这里要写成同样的一组`);
      else checkKeys(original, value, at, tag, report);
      continue;
    }
    if (Array.isArray(original)) {
      if (!Array.isArray(value)) report.problems.push(`${name}：原文是几段话，这里要写成几段话的列表`);
      continue;
    }
    if (typeof value !== "string") {
      report.problems.push(`${name}：原文是一句话，这里要写成一句话`);
      continue;
    }
    compare(name, original as string, value, tag, report);
  }
}

function findMissing(source: MessageTree, translated: MessageTree, path: string[], report: TranslationReport) {
  for (const [key, value] of Object.entries(source)) {
    const at = [...path, key];
    if (FREE_FORM.has(at.join("."))) continue;
    const other = translated[key];
    if (other === undefined) collectMissing(value, at, report);
    else if (isTree(value) && isTree(other)) findMissing(value, other, at, report);
  }
}

function collectMissing(value: MessageTree[string], path: string[], report: TranslationReport) {
  // 各语言自己定的那几组（例如中文不写国家名的句中写法）整组省略也不算漏。
  if (FREE_FORM.has(path.join("."))) return;
  if (isTree(value)) {
    Object.entries(value).forEach(([key, child]) => collectMissing(child, [...path, key], report));
    return;
  }
  report.missing.push(path.join("."));
  report.missingPaths.push(path);
}

function compare(name: string, original: string, translated: string, tag: string, report: TranslationReport) {
  const source = parse(original, "en");
  const target = parse(translated, tag);
  if (typeof target === "string") {
    report.problems.push(`${name}：句式写坏了（${target}）`);
    return;
  }
  if (typeof source === "string") return;
  for (const variable of target.variables) {
    if (!source.variables.has(variable) && !GLOBAL_VARIABLES.has(variable)) {
      report.problems.push(`${name}：原文没有变量 {${variable}}，变量名不要翻译`);
    }
  }
  for (const tagName of target.tags) {
    if (!source.tags.has(tagName)) report.problems.push(`${name}：原文没有标签 <${tagName}>，标签名不要翻译`);
  }
  for (const [variable, keys] of target.selects) {
    const allowed = source.selects.get(variable);
    if (allowed === undefined) continue;
    for (const key of keys) {
      if (!allowed.has(key)) report.problems.push(`${name}：{${variable}} 的选项「${key}」原文没有，选项值不要翻译`);
    }
  }
}
