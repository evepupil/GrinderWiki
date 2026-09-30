import { IntlMessageFormat } from "intl-messageformat";
import type { SiteModel } from "@/lib/site/model";
import type { MessageTree, SiteLocale } from "@/lib/site/schema";
import { lookupEntry, lookupText } from "./messages";

// 一种语言下的全部文字和格式：取句子、填变量、排数字和日期、生成这种语言的网址。
// 服务端和浏览器端用同一个工厂建出来，两边写出的文字一模一样。

/** 文字的位置：点分隔的路径，或者路径各段（段里本身带点、带空格时用，例如选项值）。 */
export type MessageKey = string | readonly string[];
export type MessageValues = Readonly<Record<string, string | number>>;

export interface I18n {
  readonly site: SiteModel;
  readonly locale: SiteLocale;
  readonly isDefaultLocale: boolean;
  /** 取一句话并填好变量；站点包漏了这句话时报错，构建直接失败。 */
  t(key: MessageKey, values?: MessageValues): string;
  /** 可以没有的一句话：没有时返回 undefined。 */
  maybe(key: MessageKey, values?: MessageValues): string | undefined;
  has(key: MessageKey): boolean;
  /** 几段话（例如术语页的说明），不填变量。 */
  paragraphs(key: MessageKey): readonly string[];
  /** 带标签的句子，例如「Made by <link>{brand}</link>」：标签交给调用方换成链接、加粗。 */
  parts<T>(
    key: MessageKey,
    values: MessageValues,
    tags: Readonly<Record<string, (chunks: (string | T)[]) => T>>,
  ): (string | T)[];
  /** 放进句子里的名字：英语这类语言转小写，德语这类名词大写的语言保持原样。 */
  lower(text: string): string;
  number(value: number, options?: Intl.NumberFormatOptions): string;
  /** 核查日期这类日期，例如 Sep 26, 2026。 */
  date(isoDate: string): string;
  /** 这种语言下的网址：默认语言不加前缀，其他语言加 /de 这样的前缀。 */
  path(path: string): string;
  /** 数据里的原话（材质、档位说明……）在这种语言下的译文；没有译文时用原话。 */
  value(text: string): string;
}

function pathOf(key: MessageKey): readonly string[] {
  return typeof key === "string" ? key.split(".") : key;
}

export interface I18nOptions {
  site: SiteModel;
  locale: SiteLocale;
  messages: MessageTree;
}

export function createI18n({ site, locale, messages }: I18nOptions): I18n {
  const isDefaultLocale = locale.code === site.config.defaultLocale;
  const compiled = new Map<string, IntlMessageFormat>();
  const numberFormats = new Map<string, Intl.NumberFormat>();
  const dateFormat = new Intl.DateTimeFormat(locale.tag, {
    year: "numeric",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
  const text = (path: readonly string[]) => lookupText(messages, path);
  // 每句话都能用的变量：站名和这个站的产品叫法（例如 grinder / grinders）。
  const globals: Record<string, string> = {
    site: site.config.name,
    nounOne: text(["noun", "one"]) ?? "",
    nounOther: text(["noun", "other"]) ?? "",
    nounA: text(["noun", "a"]) ?? "",
    nounTitle: text(["noun", "title"]) ?? "",
    nounTitleOne: text(["noun", "titleOne"]) ?? "",
  };
  const lowercase = text(["grammar", "lowercaseNames"]) === "yes";
  const values = lookupEntry(messages, ["values"]);

  function formatter(path: readonly string[]): IntlMessageFormat | undefined {
    const id = path.join("\u0000");
    const cached = compiled.get(id);
    if (cached) return cached;
    const source = text(path);
    if (source === undefined) return undefined;
    const format = new IntlMessageFormat(source, locale.tag);
    compiled.set(id, format);
    return format;
  }

  function missing(path: readonly string[]): Error {
    return new Error(`缺少文字「${path.join(".")}」（语言 ${locale.code}）`);
  }

  function format(path: readonly string[], input: MessageValues | undefined): string | undefined {
    const message = formatter(path);
    if (message === undefined) return undefined;
    const result = message.format<string>({ ...globals, ...input });
    return Array.isArray(result) ? result.join("") : String(result);
  }

  return {
    site,
    locale,
    isDefaultLocale,
    t(key, input) {
      const path = pathOf(key);
      const result = format(path, input);
      if (result === undefined) throw missing(path);
      return result;
    },
    maybe(key, input) {
      return format(pathOf(key), input);
    },
    has(key) {
      return text(pathOf(key)) !== undefined;
    },
    paragraphs(key) {
      const entry = lookupEntry(messages, pathOf(key));
      if (typeof entry === "string") return [entry];
      return Array.isArray(entry) ? entry : [];
    },
    parts(key, input, tags) {
      const path = pathOf(key);
      const message = formatter(path);
      if (message === undefined) throw missing(path);
      const result = message.format({ ...globals, ...input, ...tags });
      return Array.isArray(result) ? result : [result];
    },
    lower(input) {
      return lowercase ? input.toLocaleLowerCase(locale.tag) : input;
    },
    number(value, options = {}) {
      const id = JSON.stringify(options);
      let formatter = numberFormats.get(id);
      if (formatter === undefined) {
        formatter = new Intl.NumberFormat(locale.tag, options);
        numberFormats.set(id, formatter);
      }
      return formatter.format(value);
    },
    date(isoDate) {
      return dateFormat.format(new Date(`${isoDate}T00:00:00Z`));
    },
    path(path) {
      return isDefaultLocale ? path : `/${locale.code}${path}`;
    },
    value(input) {
      if (typeof values !== "object" || values === null || Array.isArray(values)) return input;
      const translated = (values as MessageTree)[input];
      return typeof translated === "string" ? translated : input;
    },
  };
}
