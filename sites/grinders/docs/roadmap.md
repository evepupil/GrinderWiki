# 磨豆机站路线图

> 状态：M2 进行中，M8 进行中 · 最近更新：2026-09-30
> 说明：磨豆机站（Grinder Wiki，2026-09-30 前叫 Grinder Index）自己的进度：收数据和上线。网站、收数据工具、多语言、上线准备这些各站共用的东西在模板的路线图 [docs/roadmap.md](../../../docs/roadmap.md)，从模板仓库 wiki-tpl 合并过来；里程碑编号和模板共用一套、不重号。
> 站点包：[sites/grinders](../) · 数据进度：[数据进度](数据进度.md) · 进度流水：`sites/grinders/docs/进度/`（2026-09-30 拆模板之前的流水在 [docs/进度](../../../docs/进度/)）

## 里程碑总览

| 里程碑 | 目标 | 状态 | 依赖 | 模块文档 | 退出标准 |
|---|---|---|---|---|---|
| [M2](#m2) 收齐美国主流型号 | 用模板 M1 的 skill 按品牌收齐美国在售的主流型号 | 进行中 | 模板 M1 | [数据进度](数据进度.md) | 品牌清单每家都有结论；主流型号入库并复核；用户确认可以公开 |
| [M8](#m8) 上线 | 正式域名 grinderwiki.com、发到 Cloudflare Workers、英语站上线并提交收录，收录得差不多再放出其他语言 | 进行中 | 模板 M3；M2 不用等收齐（现有数据先上，正式发布前用户确认数据可以公开） | [发布与收录](../../../docs/模块设计/发布与收录.md) | 英语站在正式域名上能打开、抽查通过，提交了收录；其他语言按功能 13.2 的顺序放出 |

## 当前进度

M2 进行中：第一轮收完 22 个品牌，主库从 28 款到 137 款（136 款能上网站），剩下找品牌第二轮和刀式研磨机收不收要用户定。站点包开了英语、德语、法语、西班牙语、日语五种语言，上线先只放英语。

M8 进行中（2026-09-30 开始）：用户定了域名 grinderwiki.com（还没买）、托管用 Cloudflare Workers（先选了 Pages，当天改定）；站名改成 Grinder Wiki；发布前体检用真数据跑通；2026-09-30 晚上英语站在 https://grinderwiki.com 上线：用户买好域名、绑到 Worker、开了网页分析、在 Google Search Console 验证并提交站点地图、Bing 站长工具从 Google 导入；主会话配好 hello@ 邮件转发，正式发布一次（抽查 16 项全过），用 IndexNow 通知了 204 个网址。还差用户在 Cloudflare 后台把 AI 爬虫三类都设成放行；其他语言等英语收录。

## 里程碑详情

<a id="m2"></a>

### M2 收齐美国主流型号

- 功能：1.2、1.3、15.9。
- 做法：主会话按模板的收数据 skill 派苦工，按品牌推进，进度记在 [数据进度](数据进度.md) 里。
- 范围（用户 2026-09-29 定）：只收家用线在售的型号；商用磨豆机和停产型号这一轮都先不收，型号清单照常列出。
- 等用户定：刀式研磨机收不收、找品牌第二轮收哪些品牌、Fellow 和 OXO 的品牌国家。
- 待补：Fellow 的国家还没找到依据；Eureka、Profitec 的标志以后找到官方素材页再补。

<a id="m8"></a>

### M8 上线

- 依赖模板 M3 的站点地图、robots、llms.txt、预览图和发布命令（模板 M3 三批都已做）。
- 用户 2026-09-30 定：
  - 域名 grinderwiki.com（查过没人注册，用户还没买）；站名随之改成 Grinder Wiki，联系邮箱 hello@grinderwiki.com，站标是图形不带字，不用改。
  - 托管用 Cloudflare Workers（只放静态文件），名字 grinderwiki；先选过 Pages（为了自带网页分析），用户确认 Workers 也能开网页分析后改定。
  - 按功能 13.2 先只上英语：德语、法语、西班牙语、日语在 `site.json` 写 `"published": false`，本机照常能看。
  - 不等 M2 收齐，现有数据先上线；正式发布前再和用户确认一次数据可以公开。
- 已做（2026-09-30）：
  - `site.json` 改好（站名、正式域名、联系邮箱、Worker 名字、语言上线开关）；五种语言加上产品页事实句（`phrases.overview`），翻译体检 0 处要改。
  - 用真数据只体检不上传：1,606 个文件、207 个网页、站点地图 203 个网址、分享预览图 170 张，错误 0 处；提醒 1 处——Timemore「X MilLab Wireless Portable Electric Coffee Grinder」型号名太长，标题超过 70 个字符，要在数据里改短（M2）。
  - 第一次上传没成：wrangler 4.144 由 AI 代理新建 Pages 项目时会改建成 Workers 项目；用户确认 Workers 也能开网页分析，发布改用 Workers。
- 上线（2026-09-30）：
  - 用户：买下 grinderwiki.com 并绑到 Worker；在 Cloudflare 后台开网页分析；Google Search Console 验证网站、提交站点地图；Bing 站长工具从 Google 导入。
  - 主会话：hello@grinderwiki.com 转发到 yeton92479@gmail.com（照 ankigenix.com 的做法，这个邮箱已在 Cloudflare 验证过；邮件路由自动加了 MX、SPF、DKIM）；正式发布一次——抽查临时网址和正式域名各 8 项全过，正式域名没有不收录标记；IndexNow 第一次回 403（刚发布，对方还看不到钥匙文件），模板加了等待重试后重发，通知了 204 个网址。
  - AI 爬虫：用 GPTBot、OAI-SearchBot、ClaudeBot、PerplexityBot、Google-Extended、Bytespider、bingbot 的身份访问都是 200，robots.txt 是我们自己的（Cloudflare 没有代管）。新域名的默认只在带广告的页面拦训练类和代理类爬虫，本站没有广告，所以现在什么都没拦；为了以后加广告也不拦，要在后台 Security → Settings 的 AI 爬虫策略里把 Search、Agent、Training 都设成 Allow——本机 wrangler 的登录没有这项权限，由用户点。
  - www.grinderwiki.com 还没配（打开报错）；要的话加一个跳到主域名的规则。
  - Google 富结果测试要登录 Google 才能跑，自动跑不了；等 Google 抓取后看 Search Console 的增强功能报告。
- 接下来：
  - 用户：在 Cloudflare 后台把 AI 爬虫三类都设成 Allow；过几天看 Search Console 的收录和增强功能报告。
  - 主会话：以后收了新数据就跑一次发布命令（只通知变了的网页）；修 Timemore 那款太长的型号名。
  - 英语收录得差不多了，再把其他语言改成上线。
- 开某个国家的站前，先收「这款在这个国家有没有卖」，现在只记了美国市场。

## 变更记录

| 日期 | 变化 |
|---|---|
| 2026-09-29 | M2 开始（当时在合并的路线图里） |
| 2026-09-30 | 拆出模板仓库：M2 搬进磨豆机站自己的路线图，另立 M8 上线 |
| 2026-09-30 | M8 开始：域名定为 grinderwiki.com、站名改 Grinder Wiki、托管 Cloudflare Pages、先只上英语；M8 不再等 M2 收齐 |
| 2026-09-30 | 托管改为 Cloudflare Workers；英语站发到临时网址 |
| 2026-09-30 | 英语站在 grinderwiki.com 上线，提交了收录；hello@ 邮件转发配好 |
