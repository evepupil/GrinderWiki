import { localizePath } from "@/lib/i18n/paths";
import type { SiteConfig } from "@/lib/site/model";

// robots.txt（功能 12.9）：全站对所有爬虫开放，包括搜索引擎、AI 搜索和 AI 助手的爬虫；只挡各语言的对比页——
// 它本来就写了不收录，每个型号页又链着十来种组合，一个站就有上千个对比网址，让爬虫去抓只会挤掉真正要收录的页面
// （Google 对这类组合网址的建议也是用 robots.txt 挡）。挡的规则写在放行之前，按先后顺序读规则的爬虫也不会读错。
// 定了正式域名时写上站点地图的位置。文件是公开的，里面的说明用英语写。

export function robotsTxt(config: SiteConfig): string {
  const lines = [
    "# Every crawler is welcome, including search engines, AI search and AI assistants.",
    "# Compare pages are left out: every combination has its own address and none of them is meant to be indexed.",
    "User-agent: *",
    ...config.locales.map((locale) => `Disallow: ${localizePath(config, locale.code, "/compare/")}`),
    "Allow: /",
  ];
  if (config.origin !== null) lines.push("", `Sitemap: ${config.origin}/sitemap.xml`);
  return `${lines.join("\n")}\n`;
}
