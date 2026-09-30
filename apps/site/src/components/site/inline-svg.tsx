import type { SVGProps } from "react";

// 站点包里的矢量图（站标、卡片数值前的小图标）是 SVG 原文，这里拆成 svg 标签的属性和里面的图形，
// 照常渲染成页面里的 svg，颜色跟着文字颜色走（图形里写 currentColor）。

const ATTRIBUTE = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)="([^"]*)"/g;
const parsed = new Map<string, { attributes: Record<string, string>; inner: string } | null>();

function camelCase(name: string): string {
  return name.replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase());
}

function parse(markup: string) {
  const cached = parsed.get(markup);
  if (cached !== undefined) return cached;
  const match = /^\s*<svg\b([^>]*)>([\s\S]*)<\/svg>\s*$/.exec(markup);
  let result: { attributes: Record<string, string>; inner: string } | null = null;
  if (match !== null) {
    const attributes: Record<string, string> = {};
    for (const [, name = "", value = ""] of (match[1] ?? "").matchAll(ATTRIBUTE)) {
      if (name === "class" || name === "xmlns" || name.startsWith("xmlns:")) continue;
      attributes[camelCase(name)] = value;
    }
    result = { attributes, inner: match[2] ?? "" };
  }
  parsed.set(markup, result);
  return result;
}

export function InlineSvg({ markup, ...props }: { markup: string } & Omit<SVGProps<SVGSVGElement>, "children">) {
  const svg = parse(markup);
  if (svg === null) return null;
  return <svg {...svg.attributes} aria-hidden="true" {...props} dangerouslySetInnerHTML={{ __html: svg.inner }} />;
}
