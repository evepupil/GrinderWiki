import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

// 语言档案：一种语言翻译时要交代给苦工的事（读者、语气、单复数、标点、怎么称呼……）。
// 写在翻译 skill 的 languages/<语言代码>.json 里，开新语言先写一份档案，照 zh.json 改。

export interface LanguageProfile {
  readonly code: string;
  /** 语言标签，站点没有开这种语言时检查译文用它。 */
  readonly tag: string;
  readonly name: string;
  /** 读者是谁，例如「德国、奥地利、瑞士的咖啡爱好者」。 */
  readonly market: string;
  /** 参数名放进句子中间时要不要转小写：英语这类要，德语、日语、中文不要。 */
  readonly lowercaseNames: "yes" | "no";
  /** 列举几项时的分隔符。 */
  readonly listSeparator: string;
  /** 术语表按字母分组用的字母表；空字符串表示不分组。 */
  readonly glossaryAlphabet: string;
  /** 转速单位 rpm 这种语言怎么写。 */
  readonly rpm: string;
  /** 单复数怎么写，照抄进任务书。 */
  readonly plural: string;
  /** 语气和称呼。 */
  readonly address: string;
  /** 国家名放进句子里的写法要求；null 表示直接用系统自带的国家名，不用写这一组。 */
  readonly countries: string | null;
  /** 要和系统自带国家名不同的写法：国家代码 → 写法，例如中文把 TW 写成「中国台湾」；没有就是空的。 */
  readonly countryNames: Readonly<Record<string, string>>;
  /** 这种语言特有的别的要求（标点、空格、量词……），逐条写进任务书，复核也按它查。 */
  readonly notes: readonly string[];
}

export function languagesDirectory(projectRoot: string): string {
  return path.join(projectRoot, ".claude", "skills", "wiki-translate", "languages");
}

function text(record: Record<string, unknown>, key: string, file: string): string {
  const value = record[key];
  if (typeof value !== "string") throw new Error(`语言档案 ${file} 的「${key}」要写成一段文字`);
  return value;
}

export function loadProfile(projectRoot: string, locale: string): LanguageProfile {
  const file = path.join(languagesDirectory(projectRoot), `${locale}.json`);
  if (!existsSync(file)) {
    throw new Error(`没有「${locale}」的语言档案：${file}\n照同一个目录里的 zh.json 写一份，再派活`);
  }
  const raw: unknown = JSON.parse(readFileSync(file, "utf8"));
  if (typeof raw !== "object" || raw === null || Array.isArray(raw))
    throw new Error(`语言档案 ${file} 要写成一个 JSON 对象`);
  const record = raw as Record<string, unknown>;
  const lowercaseNames = record["lowercaseNames"];
  if (lowercaseNames !== "yes" && lowercaseNames !== "no")
    throw new Error(`语言档案 ${file} 的「lowercaseNames」只能写 "yes" 或 "no"`);
  const countries = record["countries"];
  if (countries !== null && typeof countries !== "string")
    throw new Error(`语言档案 ${file} 的「countries」要写成一段文字，或者 null`);
  const rawCountryNames = record["countryNames"];
  const countryNames = rawCountryNames === undefined ? {} : rawCountryNames;
  if (
    typeof countryNames !== "object" ||
    countryNames === null ||
    Array.isArray(countryNames) ||
    !Object.values(countryNames).every((name) => typeof name === "string")
  ) {
    throw new Error(`语言档案 ${file} 的「countryNames」要写成 { 国家代码: 写法 }`);
  }
  const notes = record["notes"];
  if (!Array.isArray(notes) || !notes.every((note): note is string => typeof note === "string")) {
    throw new Error(`语言档案 ${file} 的「notes」要写成一列文字`);
  }
  const code = text(record, "code", file);
  if (code !== locale) throw new Error(`语言档案 ${file} 里的代码「${code}」和文件名对不上`);
  return {
    code,
    tag: text(record, "tag", file),
    name: text(record, "name", file),
    market: text(record, "market", file),
    lowercaseNames,
    listSeparator: text(record, "listSeparator", file),
    glossaryAlphabet: text(record, "glossaryAlphabet", file),
    rpm: text(record, "rpm", file),
    plural: text(record, "plural", file),
    address: text(record, "address", file),
    countries,
    countryNames: countryNames as Readonly<Record<string, string>>,
    notes,
  };
}
