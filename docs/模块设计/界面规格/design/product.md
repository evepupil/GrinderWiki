# 产品详情页面规格

> 所属里程碑：[M1](../../../roadmap.md#m1) · 共用规则：[站点层](../DESIGN.md)
> 对应代码：`pages/products/[slug].astro`、`features/product/`、`styles/product.css`
> 当前状态：进行中 · 最近更新时间：2026-09-26

## 1. 构建与面包屑

getStaticPaths 使用 PreparedSiteReader 的 listProducts；每款一份静态 HTML，完整正文来自已公开的同一产品。页面 title 为 `品牌 型号 specs · 站名`。React 交互区域都先渲染 HTML，禁止 client:only。

顶部 All grinders 链接首页；品牌链接首页的对应 brand 查询；最后显示型号。每层可读且可正确返回，不生成未实现的品牌页面地址。

## 2. 产品概要与图

最大容器遵循站点层。桌面左图最大 320×320，右侧品牌、唯一 h1 型号、在售状态；型号长时换行。手机图片在标题后占全宽但最大 320，居中不裁切。图库复用 ProductGallery，点击放大，只有多图才有切换。缺图时收回图片列。

品牌用次要小字，h1 桌面 40/48、手机 28/36。在售状态仅用实际 available/discontinued/unknown，文案 Available/Discontinued/Availability unknown，不能把商店上架日期当发布年。发布年有证据时放入概要，否则参数表显示缺值。

概要下三项重要读数：Burr diameter、Weight、Capacity，调用 FactValue；主数值桌面 32/40、手机 24/32。桌面三列，手机改为三行、标签与数值并排，保证数字和单位连在一起。缺值保持相同排列。标签、参数说明和来源数字的触控区域不互相覆盖。

## 3. 分组参数（本页最重要区块）

按 category.groups 顺序呈现全部定义，不按该产品已有字段删掉缺失行。桌面全部展开；手机第一组展开，其余默认折叠，点击可独立展开。优先 Radix Accordion，键盘、读屏标题与焦点均可用。

每行左侧参数名和 ParameterHelp，右侧 FactValue。参数名占约 40%，数值占剩余空间。文字参数自然换行，数字及单位不拆开；原始缺值仅「—」。manual_url 若存在只作为命名的 Manual 链接展示，不能把长 URL 堆进数字单元格。

参数来源编号来自 sourcesForProduct 的稳定顺序，与底部编号对应。每项多个出处在同一个来源弹层列出，不用悬停才可见。未解决来源冲突不在公开 facts 内，因此该项按缺值正常显示，不在产品页面暴露内部处理备注。

## 4. 官方资料与来源

参数后提供 Official product page；有明确说明书网址才显示 Manual。另给 Product data 普通链接，指向 `/data/products/<slug>.json`，供访客获取单款资料。

来源清单标题 Data sources，按网页地址与记录日期去重后的稳定编号排列。编号代表来源页面，每项显示官方来源标题链接、域名及 Recorded 日期；短原文留在产品公开资料中。长标题和网址允许任意断行；日期来自采集记录，不能用构建时间。每条锚点 `source-1` 等与编号一致。图片来源也应在列表里。

不加入猜测的综合评价、相近产品、版本切换或热门对比。没有这些数据时页面以完整参数和来源结束。

## 5. 状态与验证

来源浮层和图库继承站点层的深浅主题、Escape、焦点恢复和手机底部面板。图片失败只收回图像，产品信息继续可读。静态页面不用连接 SQLite 才能读参数。

| 标记/可访问名称 | 验证 |
|---|---|
| `[data-product-detail]`、h1 | 正确型号、完整正文与图片 |
| `[data-parameter-key]` | 所有定义都出现；缺值、单位和出处对应 |
| `[data-source-trigger]` | 点击能看到对应日期与实际外链 |
| `View larger image` | 打开真实大图，可关闭且焦点返回 |
| `Official product page`、`Product data` | 有效公开链接，无本机路径 |
| `[data-parameter-group]` | 手机默认第一组展开且可实际切换 |

桌面、手机、深色及来源/图库展开态均截图；长型号不截断，320 px 和 200% 缩放不产生整页横溢。
