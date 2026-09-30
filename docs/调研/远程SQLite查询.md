# 远程 SQLite 查询核对

> 日期：2026-09-26 · 状态：用户已选定 sqlite-wasm-http；具体版本兼容与项目性能待开发阶段验证
> 对应：[技术设计](../技术设计.md) · 用户本轮补充：数据可能很多，希望搜索与过滤直接利用可在线查询的 SQLite 技术。

## 1. 对应的技术

SQLite WASM + HTTP VFS：在浏览器后台运行 SQLite，通过 HTTP Range 请求读取网上数据库文件需要的部分。SQL 计算发生在访客浏览器，存储端只返回文件字节。

`sql.js-httpvfs` 与 `sqlite-wasm-http` 都提供这类能力。单独提「SQLite WASM」还不够：官方浏览器本地存储功能并不等于远程文件按需读取。

适用前提是公开、以读取为主的数据，有适合搜索与过滤的索引。没有好索引时，按页读取仍可能逐渐读完整张表甚至整个库。

## 2. 两个实现

| 事项 | sql.js-httpvfs | sqlite-wasm-http |
|---|---|---|
| 基础 | sql.js 的只读网络文件扩展 | 官方 SQLite WASM 的第三方 HTTP VFS |
| 按需读取 | HTTP Range；支持单文件与分块文件 | HTTP Range，提供随机读取 |
| 执行位置 | Web Worker（后台线程） | Web Worker |
| 缓存 | README 明示没有缓存淘汰，读取越多内存越大 | 提供缓存容量设置；包依赖中有 lru-cache |
| 跨源隔离 | 基本读取路径不使用共享内存是源码级推断；可选 DOM 虚拟表另有要求 | 共享后端要求 COOP/COEP；同步后端明确不要求共享内存 |
| 全文检索 | 官方博客演示 FTS5 查询 | 文档涉及 FTS 表优化；具体 npm 包中 FTS5 能力未实测 |
| 本轮 npm 最新版本 | 0.8.12，2022-09-23 发布 | 1.2.0，2023-12-12 发布 |
| 本项目取向 | 保留为原理和分块托管参照 | 用户已选用，采用同步后端和有界缓存；开发时验证并锁定具体版本 |

上表版本与发布日期由主会话直接读取 npm 注册表核对；不把发布时间或仓库未归档等同于当前生产兼容性。新版构建、手机兼容、全文检索仍需后续小验证。

## 3. 已实际验证的部分读取

读取作者的[公开配置](https://phiresky.github.io/world-development-indicators-sqlite/split-db/config.json)，得到：

- 逻辑数据库长 668,751,872 字节，约 638 MiB。
- 数据文件分成每块 10 MiB；查询页大小为 1,024 字节。
- 测试文件：[第一块](https://phiresky.github.io/world-development-indicators-sqlite/split-db/db.sqlite3.000)。主会话只读两个相邻区间，没有下载整块或整库。

| 请求区间 | HTTP 状态 | 返回区间 | 正文长度 |
|---|---|---|---|
| 0～1023 | 206 | `bytes 0-1023/10485760` | 1,024 字节 |
| 1024～2047 | 206 | `bytes 1024-2047/10485760` | 1,024 字节 |

首段包含正确的 SQLite 文件头；两次响应都有 `Accept-Ranges: bytes`，无传输压缩。实际读取的数据库正文合计 2 KiB。

这是对公开示例文件的协议验证：证明大逻辑库能分段取回，不代表我们已经运行项目 SQL、测试复杂过滤、验证浏览器跨域或测出查询性能。示例由 GitHub Pages 托管，也不能代替 Cloudflare 实际路径验收。

## 4. 大量数据需要注意的查询形状

- 官方 README 明确要求正确的数据库和索引结构，且说明 `SCAN TABLE` 可能下载大部分表；覆盖索引可以减少回到数据表读取。
- 品牌、数值范围、多选、排序、分页需要按实际组合验证。页面只显示二十条，不代表只读二十条记录。
- 筛选项命中数和同类分布属于统计查询，可能比结果列表读更多数据。固定口径的同类统计可在发布时先算好；动态过滤统计要测最差组合。
- 名称与别名先规范化，再用 SQLite 文字索引检索。拼写相近建议另用少量候选排序，不退回下载全库的名称数组。
- 参数查询文件只包含允许公开的记录与索引，图片以地址引用，减少文件体积和备份职责混淆。
- 一轮查询固定使用同一文件地址；更新内容时换新地址，防止缓存混入不同版本的数据页。此规则用于查询正确性，不增加整站备份要求。

## 5. 托管与浏览器条件

| 条件 | 核对结果与边界 |
|---|---|
| Workers Static Assets 单文件 | 25 MiB；不能直接放任意大的单文件数据库 |
| Static Assets 的 Range | 产品文档没有在本轮取得的页面里给出足够明确的完整承诺；实际路径未验证，不按已通过写入方案 |
| 分块静态托管 | sql.js-httpvfs 文档支持；能把大逻辑库拆成小文件，但需要维护对应配置 |
| R2 文件读取 | 官方 GetObject 支持 Range；大库单文件托管的建议入口，尚未创建资源或实测自有域名 |
| 跨域读取 | 配置 GET、HEAD 和需要的请求头；允许脚本读取 Content-Range、Accept-Ranges、ETag 等响应信息，具体以驱动读取方式验证 |
| 压缩与缓存 | SQLite 使用文件字节偏移；必须验证返回的区间与原始字节一致，不能默默接受整文件 200 响应 |
| 第三方广告 | 优先验证不要求整站跨源隔离的同步后端；广告实际兼容性仍未测试 |

R2 标准存储当前免费额度为每月 10 GB-month、100 万次写入类操作、1,000 万次读取类操作；超过后存储每 GB-month 0.015 美元，读取每百万次 0.36 美元，出口流量免费。一条 SQL 可触发多次分段读取，费用按实际操作和缓存效果计算。本轮只核对公开定价，未开通服务或确认账户套餐。

## 6. 来源与取证范围

| 来源 | 关键原文或作用 |
|---|---|
| [sql.js-httpvfs README](https://github.com/phiresky/sql.js-httpvfs) | "read-only HTTP-Range-request based virtual file system"；"without fully downloading it"；"no cache eviction" |
| [作者的原理与演示](https://phiresky.github.io/blog/2021/hosting-sqlite-databases-on-github-pages/) | SQLite、FTS5 查询和按需读取示例；博客中的读取量不作为本项目性能结果 |
| [sqlite-wasm-http README](https://github.com/mmomtchev/sqlite-wasm-http) | "additional HTTP VFS driver that uses HTTP Range requests"；同步后端 "does not require SharedArrayBuffer"；缓存配置示例 |
| [官方 SQLite WASM](https://sqlite.org/wasm/doc/trunk/index.md) | HTTP VFS 属于第三方扩展；浏览器本地存储能力与远程读取区分 |
| [sql.js-httpvfs 注册表](https://registry.npmjs.org/sql.js-httpvfs) · [sqlite-wasm-http 注册表](https://registry.npmjs.org/sqlite-wasm-http) | 主会话直接核对版本、发布时间、依赖 |
| [Cloudflare 静态资源限制](https://developers.cloudflare.com/workers/platform/limits/) | 静态资源单文件 25 MiB |
| [R2 API 能力](https://developers.cloudflare.com/r2/api/s3/api/) | GetObject 的 Range；HeadObject 的 Range 无实际作用 |
| [R2 跨域设置](https://developers.cloudflare.com/r2/buckets/cors/) | AllowedMethods、AllowedHeaders、ExposeHeaders 的用途 |
| [R2 定价](https://developers.cloudflare.com/r2/pricing/) | 主会话重新获取并核对标准存储价格与免费额度 |

三路侦察：w29bs6 原始库机制，wn5snx 托管条件，w6cvfd 替代实现。第三路首次追查全文检索编译选项超时，主会话要求停止继续检索、仅整理已得证据，随后回报完成；FTS5 二进制能力保留为未验证。主会话复核两份 README、npm 数据、R2 文档，并独立执行上述两次 Range 请求。

未完成项：真实产品数据查询基准、浏览器发行包 FTS5、连续查询内存上限、手机浏览器、自有 Cloudflare/R2 的 206 与跨域响应。没有安装项目依赖、启动开发服务器、开发或部署。
