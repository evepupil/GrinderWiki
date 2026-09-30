import { readFileSync } from "node:fs";
import path from "node:path";
import type { NextConfig } from "next";

/**
 * 站点开了几种语言（站点包 src/data/site.json 的 locales；发布构建 WIKI_RELEASE=1 只数已上线的，
 * 和 src/lib/site/release.ts 一致）。其他语言的页面文件叫 page.localized.tsx，只有一种语言时不认这种文件名，
 * /de/… 这套页面整个不生成（静态导出不允许一套页面一个都不生成）。
 */
function siteLocaleCount(): number {
  try {
    const bundle = JSON.parse(readFileSync(path.join(process.cwd(), "src", "data", "site.json"), "utf8")) as {
      site?: { locales?: { published?: boolean }[] };
    };
    const locales = bundle.site?.locales ?? [];
    const counted = process.env["WIKI_RELEASE"] === "1" ? locales.filter((l) => l.published !== false) : locales;
    return Math.max(counted.length, 1);
  } catch {
    return 1;
  }
}

const nextConfig: NextConfig = {
  // 静态导出：全部页面在本机构建成文件后上传，线上不需要 Node 服务器。
  output: "export",
  // 每个页面生成成「目录/index.html」，静态托管按目录取文件，网址统一以斜杠结尾。
  trailingSlash: true,
  // 产品图在导出数据时已压成 WebP，不走 Next.js 的在线图片处理。
  images: { unoptimized: true },
  pageExtensions: siteLocaleCount() > 1 ? ["tsx", "ts", "localized.tsx"] : ["tsx", "ts"],
  // 英语和其他语言各有一套页面外框，找不到页面时用全站统一的 404 页。
  experimental: { globalNotFound: true },
};

export default nextConfig;
