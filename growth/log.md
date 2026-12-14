# Grinder Wiki 增长日志

> 每条一行起：`日期 · 武器 · 做了什么 · 结果`。每周复盘结论也记在这里。上线到 2026-12-09 的经过见 `sites/grinders/docs/roadmap.md` 的 M8。

- 2026-12-14 · audit · 首次建档体检（growth/data/audit-2026-12-14.md）：robots、sitemap(1266，带 hreflang)、canonical、JSON-LD、每页 OG 图、llms.txt、IndexNow key 都在线可用；发现 http 首页 200 不跳 https、尾斜杠 307、www 没有 DNS 记录、缺 /contact /privacy /terms
- 2026-12-14 · foundation/robots-and-crawlers · CF bot_management 读出全部 disabled，robots 未被 CF 托管，AI 爬虫全放行
- 2026-12-14 · measure/search-console-data · Bing 数据存档：10-02 起累计 1129 展示、30 点击；近 28 天 871 展示、23 点击；收录 InIndex 453(12-03) → 1198(12-13)，六语言上线后一周翻了一倍多；InLinks=0
- 2026-12-14 · links/unlinked-mentions · Serper 搜品牌名站外 0 条结果：目前没有任何站外提及
- 2026-12-14 · measure/web-analytics · CF 边缘流量 30 天基线存入 growth/data/cf-traffic.csv（含爬虫，12-07 发布当天 PV 11005 是爬虫高峰）
- 2026-12-14 · growth-session · 全图盘点见 growth/data/arsenal-review-2026-12-14.md；阶段判断：Google 收录卡在 68，主要矛盾是零外链
- 2026-12-14 · measure/search-console-data · 用户截图 GSC 近 28 天：28 点击、4,005 展示、CTR 0.7%、平均排名 21.8（上一张 11-08～12-05 为 15 点击、2,661 展示）。日展示在 12-07 六语言上线后从约 120 涨到 12-12 的约 520，Bing 同期收录 460 → 1198，两边都指向多语言上线是这波增长的原因
- 2026-12-14 · onpage/url-and-canonical · Cloudflare：打开 Always Use HTTPS（http → 301 https）；加 www 解析 + 301 到主域名；不带尾斜杠的网页改 301（原来是 Workers 默认的 307）。线上逐条 curl 验证通过，静态文件不受影响
- 2026-12-14 · onpage/eeat-trust-pages · 模板加联系页和隐私页（六种语言），合并后发布上线（版本 611cd497），线上抽查 16 项全过；IndexNow 通知 1278 个网址（每页页脚都变了，算真实改动）
