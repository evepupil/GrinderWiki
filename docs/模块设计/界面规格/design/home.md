# 首页页面规格

> 所属里程碑：[M1](../../../roadmap.md#m1) · 共用规则：[站点层](../DESIGN.md)
> 对应代码：`pages/index.astro`、`features/catalog/`、`styles/catalog.css`
> 当前状态：进行中 · 最近更新时间：2026-09-26

## 1. 数据与入口

构建时从公开库取得默认第一页、总数、品牌、品类和查询库网址。`CatalogExplorer` 的参数固定为 `initialPage: CatalogPage`、`initialQuery: CatalogQuery`、`category: CategoryDefinition`、`brands: readonly string[]`、`databaseUrl: string`。Astro 使用 `client:load`，保留服务端生成的真实列表 HTML。站名与布局传 SiteLayout；不导入主库或存储包到 React。

页面主体上边距 24、下边距 48；标题 `Coffee grinders`（桌面 40/48，手机 28/36），数量紧邻小一档，随查询变化。无营销副标题。

## 2. 品牌与状态栏

桌面左栏按站点层 224/208 px；标题 Filters 与 Clear，下面 Brand 分组默认展开。品牌各占最小 44 px 一行，真实复选框及名称，支持多选。品牌多于 6 个时才出现 `Find a brand` 输入；它只筛品牌选项，不改变产品条件。底部 `Include discontinued` 复选框。没有实现的参数筛选不出现。

1023 px 以下侧栏变为 Filters 按钮打开的底部 Radix 对话框，最高 85% 可视高度。保持同一组状态，Close 按钮可点、Escape 可关，焦点返回触发按钮。桌面和手机的控件 ID 不重复。

## 3. 条件与工具条

右栏最小宽为 0。第一行放已选品牌、包含停产和 Clear filters；每个条件有单独移除按钮。结果数量与加载/错误状态靠右，窄屏可换行。

下一行从左到右：排序下拉、每页数量、Table/Cards 切换。排序默认 Newest first；所有 sortable 数值参数均有 low to high/high to low，名称与方向清楚，范围值按下限排序的规则放在此控件的可访问说明。每页可选 6、12、24、48，默认 12。桌面控件高 36，手机 44。

切条件、排序或每页数量后回到第一页，网址通过 queryToSearch 更新；分页保留其他条件。前进/后退与带品牌链接恢复相同条件。首个带条件加载有 aria-busy，旧请求不能改变新的条件或网址。

## 4. 产品结果（本页最重要区块）

桌面默认 Table：完整语义表格，表头为 Product、Burr diameter、Weight、Capacity、Adjustment，来自品类 listFields 的对应定义。参数表头有 ParameterHelp。产品列含 64×72 图、较小品牌、18/26 半粗型号链接；参数使用 FactValue（原值、公制副值、来源按钮）。一行最小 88 px，仅细分隔线，悬停浅底；缺图收回图片，缺值为「—」。本轮无比较勾选框或假刻度。

手机默认 Cards，一列；平板两列，桌面 Cards 三列。每张卡以细线分隔，图片与完整型号在上部，四个关键参数排紧凑的名值清单；所有字段均可访问来源。型号可以换行，图片不裁切。Table 视图在手机仍可选择，只在结果区域横滑，不撑宽整页。

切换视图即时完成，不重新请求数据，不改变查询条件。在同一次访问保留用户选择，不把某款图片/参数硬编码在 JSX。

## 5. 分页与状态

底部左侧 `1–12 of N`；右侧 Previous、当前页与页数、Next。第一页/末页按钮正确禁用，没有数据不显示虚假的页码。翻页后结果区域进入忙碌状态；成功后焦点与视线可回到结果标题，不强行跳到页首。

无结果仍保留工具与筛选：`No grinders match these filters.` + Clear filters。失败保留条件和已可读结果，显示 `Couldn't update the results.` + Retry；重试走同一公开库连接恢复。失败细节只进调试，不显示 SQL 或本机路径。连续修改条件最多执行当前一项并保留最新待执行条件。

## 6. 验收定位

| 标记/可访问名称 | 验证 |
|---|---|
| `[data-catalog]`、`[data-result-count]` | 正确总数、aria-busy 与错误区域 |
| `[data-product-slug]` | 每个结果对应真实产品，表格/卡片均提供 |
| `Sort by`、`Results per page` | 排序/数量改变后实际结果与页码正确 |
| `Table`、`Cards` | 切换呈现，手机无整页横溢 |
| `Filters`、品牌可访问名称 | 桌面与手机多选一致 |
| `Previous page`、`Next page` | 边界禁用、实际翻页 |
| `Retry`、`Clear filters` | 失败恢复与空状态 |

本页不写排版单元测试。参数计算与查询队列测核心逻辑，页面用构建产物的真实点击与截图验收。
