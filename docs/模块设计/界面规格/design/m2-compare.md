# M2 对比页

> 所属里程碑：[M2](../../../roadmap.md#m2) · 当前状态：进行中 · 最近更新：2026-09-27
> 上游：[站点层](../DESIGN.md) · [接口](../../M2检索与对比接口.md)
> 对应代码：`pages/compare.astro`、`features/compare/`、`styles/compare.css`

## 数据与结构

固定入口 `/compare/`，产品标识仅在网址 product 参数中，规范后最多四款。页面先生成有标题、添加控件和说明的 HTML，React 恢复指定产品后显示比较数据，默认资料不能冒充指定组合。CompareExplorer 参数 `{databaseUrl,category,brands}`；通过共享客户端 products 取最多四份资料，缺失标识明确提示并可移除。

## 页头与工具

选中两款后 h1 为各型号用 vs 相连，超过两款时标题 Compare grinders，型号全称保留在列头。不满两款显示 Add grinders to compare。工具行含 Add a grinder（满四款禁用）、Only differences、Copy link；复制成功短提示即可。添加/替换用 ProductPicker，现有型号不重复出现。

## 表格与摘要

桌面左侧参数栏 224 px，剩余宽度等分；每款列头依次显示完整型号链接、64×72 官方图、Remove 和 Replace。列头在顶栏下保持可见。参数按品类分组折叠，所有产品同一行对齐，缺值「—」，来源与说明复用现有组件。优值仅按 compareProducts 给出的标识显示客观标签，如 Lower weight，不加综合评分。

手机一屏显示两款，每款约一半结果宽度，第三第四款在同一横滑区域，表头与参数一起滑；参数名以跨列标签行显示。只有表格区域横滑，页面标题和工具条正常换行。长型号不截断，来源触控区 44 px，不遮挡相邻数据。

摘要最多三条，使用真实数值差异并带参数名。优先采用现有formatFact换算差值，明确哪款相差多少，不把范围中值当实测值。相同项开关只隐藏所有值相同的参数行，分组没有剩余行时收回该组。没有差异时显示简短 No differences in the recorded specifications。

## 状态与验证

加载显示正在恢复当前组合，失败可重试且保留已选标识。增删替换都更新网址，前进后退恢复对应列；关闭页面释放共享服务。列头操作不会误触产品链接。复制失败显示可选中的当前链接。

页面根 `data-comparison`，每列 `data-compare-slug`，每行 `data-compare-parameter`。真实验证两款到四款、移除回一款、替换、防重复、复制、只看不同、来源、手机两列与横滑、深色、无效标识和恢复错误。
