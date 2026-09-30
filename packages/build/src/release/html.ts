// 从构建好的网页里读体检要看的几样东西：标签的属性、标题、摘要、正式网址、结构化数据、站内链接。
// 网页是 Next.js 生成的，写法固定（属性一律双引号），用正则读就够，不引入完整的 HTML 解析器。

export type Attributes = ReadonlyMap<string, string>;

const ENTITIES: Readonly<Record<string, string>> = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", apos: "'" };

export function decodeEntities(text: string): string {
  return text.replace(/&(amp|lt|gt|quot|#39|apos);/g, (_, name: string) => ENTITIES[name] ?? "");
}

export function parseAttributes(tag: string): Attributes {
  const attributes = new Map<string, string>();
  for (const match of tag.matchAll(/([a-zA-Z_:][-a-zA-Z0-9_:.]*)="([^"]*)"/g)) {
    const [, name, value] = match;
    if (name !== undefined && value !== undefined) attributes.set(name.toLowerCase(), decodeEntities(value));
  }
  return attributes;
}

/** 某种标签的全部属性表，例如全部 <meta>。 */
export function tagsOf(html: string, name: string): Attributes[] {
  return [...html.matchAll(new RegExp(`<${name}\\b[^>]*>`, "gi"))].map((match) => parseAttributes(match[0]));
}

export function htmlLang(html: string): string | undefined {
  return tagsOf(html, "html")[0]?.get("lang");
}

export function pageTitle(html: string): string | undefined {
  const match = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  return match?.[1] === undefined ? undefined : decodeEntities(match[1]).trim();
}

export function metaContent(html: string, key: string): string | undefined {
  const tag = tagsOf(html, "meta").find((meta) => meta.get("name") === key || meta.get("property") === key);
  return tag?.get("content");
}

export function linkHref(html: string, rel: string): string | undefined {
  return tagsOf(html, "link")
    .find((link) => link.get("rel") === rel)
    ?.get("href");
}

export function jsonLdBlocks(html: string): string[] {
  return [...html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/gi)].map(
    (match) => match[1] ?? "",
  );
}

/** 网页里写到的全部地址：href 和 src。 */
export function referencedUrls(html: string): string[] {
  return [...html.matchAll(/\s(?:href|src)="([^"]*)"/g)].map((match) => decodeEntities(match[1] ?? ""));
}
