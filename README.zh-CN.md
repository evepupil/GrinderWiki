# GrinderWiki

[English](README.md) | 简体中文

**GrinderWiki** 是独立咖啡磨豆机参数百科与对比网站 **[Grinder Wiki（grinderwiki.com）](https://grinderwiki.com)** 的开源代码仓库、站点配置、多语言译文库及 AI 辅助采数与翻译工作流。

底层驱动这套站点的通用框架叫 **Wiki Forge**——只要替换一份品类参数定义和站点配置，就能用同一套静态建站引擎、数据校验管线与发布工具，快速上线任意品类的硬件参数数据库。

- **线上正式站：** <https://grinderwiki.com>（已上线英语、德语、法语、西班牙语、日语、简体中文共 6 种语言）
- **开放数据下载（CSV / JSON）：** <https://grinderwiki.com/data/> · [GitHub 数据仓](https://github.com/evepupil/coffee-grinder-specs) · [Hugging Face 数据集](https://huggingface.co/datasets/evepupil/coffee-grinder-specs) · [Kaggle 数据集](https://www.kaggle.com/datasets/yeton92479/coffee-grinder-specs)
- **交互选型与数据报告：** [Hugging Face Space 在线筛选工具](https://huggingface.co/spaces/evepupil/coffee-grinder-finder) · [Kaggle 2026 数据分析笔记](https://www.kaggle.com/code/yeton92479/coffee-grinder-specs-2026-eda)
- **AI 与程序索引：** [`llms.txt`](https://grinderwiki.com/llms.txt) · [`llms-full.txt`](https://grinderwiki.com/llms-full.txt)
- **数据来源与核对说明：** <https://grinderwiki.com/about/>

<p align="center">
  <img src="docs/images/home.png" alt="Grinder Wiki 首页参数列表" width="100%" />
</p>

## 为什么要做 Grinder Wiki

网上大多数硬件参数对比站都会混杂联盟返利链接、主观评分或者互相抄袭的过时参数。Grinder Wiki 只关注一件事——把可核查的官方硬参数整理清楚：

- **每一项参数都挂原始出处**：每个数值都附带来源网页、来源类别（优先品牌官网产品页、官方商店与 PDF 说明书；官网没写的才用大型零售商或官方新闻稿补齐）和核对日期。
- **不替厂商瞎猜缺失值**：没有数值的参数明确区分「厂商未公布」「来源说法不一（裁决前暂不上站）」和「不适用（例如手摇磨豆机的电机功率）」。
- **零返利、零软文、不打主观分**：只展示厂商官方商店的美元建议零售价（附取页日期）和硬件规格本身。

## 线上站点核心能力

- **多维度筛选与排序**：支持按驱动方式（电动/手摇）、磨盘形状（平刀/锥刀）、磨盘直径、调节方式、重量、内置电子秤、品牌、品牌所在国家与在售状态组合筛选，支持卡片/表格视图切换与自定义表格列，所有条件写进网址方便分享。
- **多款并排对比**：最多支持 4 款型号并排对比，自动提炼关键差异总结、高亮更优指标，支持一键只看不同项。
- **数据计算出的衍生参考**：同类百分比水平刻度、同类之最标签、参数相近型号推荐、基于参数自动生成的常见问答、11 个单项排行、参数术语分布图与品牌国家分类。
- **六种语言与单位自适应**：线上已覆盖英语、德语、法语、西班牙语、日语和简体中文，英语页显示美制与公制对照，其余语言自动使用公制，页面间互相标注语言版本。
- **面向搜索引擎与 AI 检索优化**：纯静态直出页面、自动生成社交分享预览图、全套结构化数据标记，每款型号旁提供独立 JSON 与 Markdown 文件，并提供全站 `llms.txt`、开放数据下载与 Cloudflare Workers 一键发布。

<p align="center">
  <img src="docs/images/compare.png" alt="Grinder Wiki 多款磨豆机并排对比" width="49%" />
  <img src="docs/images/product.png" alt="Grinder Wiki 单款磨豆机参数详情页" width="49%" />
</p>

## 开放数据（无需克隆代码即可使用）

如果你只需要磨豆机参数数据来做电子表格整理、研究或接入 AI 应用，可以直接前往 **[grinderwiki.com/data](https://grinderwiki.com/data/)** 下载最新数据文件，也可以在 **[GitHub Releases](https://github.com/evepupil/GrinderWiki/releases/latest)** 获取每次发布的数据集归档快照：

- **全量压缩包（`grinders-dataset.zip` 与 `SHA256SUMS.txt`）**：打包以下全部 5 个公开文件并附带 SHA-256 校验清单，方便一次性下载与核对完整性。
- **参数总表（`grinders.csv`）**：一款一行、每个参数一列（统一采用公制单位），并明确标出未公布与存疑字段。
- **来源明细表（`grinders-sources.csv`）**：每条参数值对应的出处网址、来源类别与核对日期。
- **完整数据包（`grinders.json`）**：包含参数定义、单位规则、全部机型与来源信息的完整结构化文件。
- **纯文字全集与索引（`llms-full.txt` & `llms.txt`）**：方便大模型一次性读取的全部产品纯文本档案及站点 AI 目录。

数据免费开放使用，使用时请注明源自 **Grinder Wiki** 并回链至对应产品页面。

## 仓库目录结构（Wiki Forge）

- `apps/site/` — 基于 Next.js 静态导出的前端网站、多语言路由、浏览器端筛选对比交互，以及构建后的收录与数据导出脚本。
- `apps/cli/` — 本地命令行工具（`pnpm wiki`），负责资料校验、SQLite 入库、备份、翻译派活与复核、数据导出、发布前体检与 Cloudflare Workers 部署。
- `packages/catalog/` — 品类参数校验、单位换算、筛选排序、排行、相似度计算与网址状态解析。
- `packages/storage/` — 本地 SQLite 主库读写、图片存储、数据库迁移与备份。
- `packages/build/` — 站点包导出、产品图片压缩裁剪、发布体检、线上抽查与搜索引擎通知工具。
- `sites/grinders/` — **Grinder Wiki** 磨豆机站点包（参数结构、展示规则、品牌矢量标志、六语译文以及路线图和进度记录）。
- `sites/example/` — **厨刀样例站（Knife Index）**配置与示例数据，用于在没有私人主库时开箱运行。
- `.claude/skills/` — 供 AI 代理使用的产品资料采集与多语言翻译工作流说明和辅助脚本。
- `docs/` — 项目需求、技术与架构设计、前端规范、同行调研与模块设计文档。

> **关于本地数据库**：磨豆机正式主库（`sites/grinders/catalog.sqlite`）与采集存档（`sites/*/inbox/`）只保存在本地，不进入 Git 仓库。克隆仓库后，本地预览和构建会自动使用自带的厨刀样例站生成示例数据库，可直接跑通完整流程。

## 本地运行与常用命令

依赖 **Node.js >= 24** 与 **pnpm >= 10**：

```powershell
pnpm install --frozen-lockfile
pnpm check                           # 格式检查、代码规范、类型检查、单元测试与静态构建
pnpm --filter @wiki-forge/site dev   # 启动本地预览（首次运行会自动用样例站建库并导出）
```

常用管理命令：

```powershell
pnpm wiki export --site <站点>                # 从 SQLite 主库导出网站数据和产品图
pnpm wiki check  --site <站点> --dir <目录>   # 仅检查待入库资料，不写主库
pnpm wiki ingest --site <站点> --dir <目录>   # 检查并写入主库
pnpm wiki backup --site <站点>                # 备份 SQLite 主库
pnpm wiki translate gaps --site <站点> --locale all
pnpm wiki deploy --site <站点> --dry-run                      # 执行完整发布前体检（不上传）
pnpm wiki release-data --site <站点> [--dry-run] [--tag <标签>] # 打包数据集与 AI 索引并发布到 GitHub Release
```

## 开源协议与版权说明

- **程序代码**：采用 [MIT License](LICENSE) 开源。
- **产品名称与图片**：所有品牌商标、型号名称及产品官方图片版权均归原制造商所有，本站仅作中立的硬件规格资料展示。如有勘误或图片下架需求，请联系 `hello@grinderwiki.com`。
