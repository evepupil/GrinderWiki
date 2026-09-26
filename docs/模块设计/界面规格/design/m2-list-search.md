# M2 列表与全站搜索

> 所属里程碑：[M2](../../../roadmap.md#m2) · 当前状态：进行中 · 最近更新：2026-09-27
> 上游：[站点层](../DESIGN.md) · [接口](../../M2检索与对比接口.md)
> 对应代码：`features/catalog/`、`features/search/`、`layouts/SiteLayout.astro`

## 共用约定

沿用现有颜色、字号、间距与基础控件，页面不换视觉方向。CatalogExplorer 原参数保持；查询服务使用 acquireCatalogClient 共享线程。顶栏、过滤、对比输入彼此有独立响应编号。

## 顶栏搜索

在站名与导航旁加入宽 320 px 的搜索框，窄屏移到顶栏下独立一行，宽度随容器；高度与现有控件一致。可访问名称 Search grinders，提示 Search grinders…；按 `/` 聚焦，输入其他控件时不抢键盘。输入至少两字符后 250 ms 查询，最多八条产品建议及匹配品牌入口。建议显示官方缩略图、品牌和完整型号，Enter 打开已选项，无选中项时回首页 `?q=`。方向键移动、Escape 关闭、失焦关闭；近似项明确标为 Similar names。失败保留输入并提供回车查列表的入口。

共享 ProductPicker 只显示产品建议，签名为 `{databaseUrl,category,brands,excludeSlugs,onSelect,label}`；供对比新增或替换使用，独立用途 compare-search。SearchBox 签名为 `{databaseUrl,category,brands}`，作用于全站。

## 筛选栏

保留品牌与在售。按 category 分组追加 enum/multiselect 复选项、boolean 的 Any/Yes/No 选择、每个数值参数的最小/最大输入。各分组默认收起，品牌默认展开；当前存在条件的分组自动展开。每个标题有 ParameterHelp，选项后显示命中数；为零且未选中项不可选，选中项始终能取消。

数值输入必须标注单位。美国站重量输入 lb、容量 oz、尺寸 in，年份和转速功率沿原单位；转换逻辑统一在规则包，网址和 SQL 保存公制。空输入表示无边界，下限大于上限在该组显示简短提示，不能静默把它显示为已应用条件。手机底部面板复用同一套控件，最高 85% 屏幕。

## 条件、搜索与列

标题下增加场景按钮，直接套用 category.scenarios 的条件。工具条加入 Filter results 输入（可访问名称 Filter results），保留当前其他条件。无结果时显示真实近似型号或 Remove filters 入口，不能编建议。

已选条件展示品牌、关键词、区间、选项和真假值，逐个移除；Clear filters 清除全部条件并回第一页，但保留视图与自选列。自选列为 Columns 菜单，列出允许参数；默认 category.listFields，选择写 columns 参数，最多八列，产品列固定存在。表格局部横滑，不能撑大整页。

## 对比选择

每行/卡片增加 checkbox，名称 `Compare <model>`；最多四款，满后未选项禁用。选择跨页保留，首页网址以重复 compare 参数保存；过滤、翻页与 columns 不应互相抹掉网址状态。下方固定对比栏显示已选型号、移除操作与 `Compare N grinders`；不足两款时不显示进入对比的主按钮。正文留出对比栏高度。

比较入口为 `/compare/?product=…&product=…`，顺序与勾选一致。产品详情增加普通链接 `Compare this grinder`，直接带当前标识，不依赖先运行脚本。

## 检查点

保留 M1 data-catalog、data-product-slug 与结果数量标记。新增 `data-filter-key`、`data-comparison-tray`。覆盖搜索与参数组合、空结果、零选项、快速改条件、网址前进后退、跨页勾选、列切换、手机触控与错误重试；纯样式不写单测。
