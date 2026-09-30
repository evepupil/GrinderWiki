// robots.txt（功能 12.9）：全站对所有爬虫开放，包括搜索引擎、AI 搜索和 AI 助手的爬虫；
// 定了正式域名时写上站点地图的位置。文件是公开的，里面的说明用英语写。

export function robotsTxt(origin: string | null): string {
  const lines = [
    "# Every crawler is welcome, including search engines, AI search and AI assistants.",
    "User-agent: *",
    "Allow: /",
  ];
  if (origin !== null) lines.push("", `Sitemap: ${origin}/sitemap.xml`);
  return `${lines.join("\n")}\n`;
}
