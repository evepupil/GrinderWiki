# M1 站点界面规格

> 模块定位：真实样板站的统一主题、控件和页面接口。
> 对应代码：`apps/site/src/`；所属里程碑：[M1](../../roadmap.md#m1)
> 当前状态：进行中 · 最近更新时间：2026-09-26
> 上游：[前端设计](../../前端设计.md) · [跨层接口](../M1样板站接口.md) · [主题与产品页面](../主题与产品页面.md)

## 0. 验收标准与真实性

本轮两种页面：首页，以及每款已通过发布检查的产品详情。默认正文与图片进入 HTML；脚本关闭仍能浏览参数。首页真实执行品牌、状态、排序、翻页和表格/卡片切换；详情真实打开来源、参数说明和大图。电脑 1440×900、手机 390×844、窄屏 320、深浅主题、空结果与错误状态均检查。

只用入库后的产品、参数与官方图。没有编造数据；Grinder Index 为可配置的样板站名。未配置域名和联系邮箱，不造正式地址。对比、搜索、排行、品牌与术语独立页在后续里程碑接入，本轮不显示无效入口。

## 1. 参照与页面

沿用已选 C 首页图的密度、细线、蓝黑色文字和对齐参数；Apple 的并列读数、RTINGS 的参数层级为参照。首页第一屏直接看到型号、图片和数值，不添加欢迎区或营销标题。

| 页面 | 核心内容 | 区块 |
|---|---|---|
| `/` | 读产品并按品牌、状态和数值排序 | 标题与数量、品牌侧栏、条件与工具条、参数列表/卡片、分页、共用页脚 |
| `/products/<slug>/` | 查某款产品的完整事实及来源 | 面包屑、品牌型号与图、关键参数、五组完整参数、官方资料、来源清单 |

## 2. 主题

全部颜色、字体、字号、间距、圆角、边框、焦点、控件尺寸与断点逐项沿用上游前端设计第 2～5 节，不另挑风格。集中在 `styles/tokens.css`，全局规则在 `styles/global.css`。Tailwind 4 与 CSS 变量配合；业务样式只用这些命名值。

字体由 `@fontsource/inter` 和 `@fontsource/ibm-plex-mono` 本地打包，加载时显示后备字。字体仅加载拉丁字符常用字重 400、500、600、700；数值只需 400、500。

补充布局令牌：最大容器 1424 px；桌面侧栏 224 px、间隔 32 px；1024～1279 侧栏 208 px、间隔 24 px；桌面表格最小宽 736 px；详情图区域 320 px；列表图片 64×72 px；手机图片 64×88 px。桌面页边距 48 px、平板 24 px、手机 16 px。桌面行高至少 88 px，长型号自然增高。表格外层最小宽为 0，只有表格区域允许横滑。

## 3. 共用组件签名

React 组件全部从单一控件体系构建，弹层与对话框使用 `radix-ui`。基础控件采用 shadcn 风格的本地实现，外观完全服从主题。使用真实 button、input、select、table 元素；不在展示层写单元测试。

| 文件与导出 | 参数 |
|---|---|
| `components/ui/Button.tsx` → `Button` | 原生按钮属性 + `variant?: 'primary'|'secondary'|'ghost'`、`size?: 'default'|'compact'`；默认 type=button |
| `components/ui/Input.tsx` → `Input` | 原生输入属性 |
| `components/ui/Select.tsx` → `Select` | 原生下拉属性，选项由 children 提供 |
| `components/catalog/SourcePopover.tsx` → `SourcePopover` | `sources: readonly SourceEvidence[]`、`number: number`、`label: string` |
| `components/catalog/ParameterHelp.tsx` → `ParameterHelp` | `definition: ParameterDefinition` |
| `components/catalog/FactValue.tsx` → `FactValue` | `fact: ProductFact|undefined`、`definition: ParameterDefinition`、`sourceNumber?: number` |
| `components/catalog/ProductImage.tsx` → `ProductImage` | `image: PublicImage|undefined`、`size: 'thumbnail'|'detail'`、`eager?: boolean` |
| `components/catalog/ProductGallery.tsx` → `ProductGallery` | `images: readonly PublicImage[]`、`model: string` |
| `layouts/SiteLayout.astro` | `site: SiteConfig`、`title: string`、`description?: string`、默认 slot |

FactValue 调用共用 formatFact，主值等宽，副值小一档。缺值仅显示「—」，不显示空来源按钮。来源按钮上标数字与问号分开，点击后显示来源标题、域名、记录日期和普通网页链接。证据原文留在产品数据中，页面不展示采集备注。桌面最大宽 320 px；触屏下用底部对话框，最大高 70%，Escape 关闭并返回焦点。点击热区桌面最小 24、触屏最小 44 px；弹层打开后保持同一种形式直到关闭。

ProductImage 使用完整图比例，不裁切；加载前以尺寸预留空间，错误后收回图像。ProductGallery 默认最大 320×320，点击主图打开最大 640 px 且不超过视口的对话框；多图才显示缩略图与前后按钮。

SiteLayout 桌面顶栏高 72，手机高 56，左侧站名、All grinders 导航；不加未实现的菜单或搜索框。一个页面只有一个 h1。页脚使用小字 `Product images belong to their respective manufacturers.`，配置了联系邮箱才显示 Contact，当前语言显示 English，不加无效切换。

## 4. 状态与文案

交互项须有默认、悬停、焦点、禁用及忙碌状态；错误仅出现在受影响区域。正文无实现备注、版本标签、无意义在线状态和反复的标题加说明。无结果：`No grinders match these filters.` + `Clear filters`；查询失败：`Couldn't update the results.` + `Retry`；正在查询以结果区域 aria-busy 和简短 Updating results 表达。

按系统切深浅主题，减少动态效果时去掉位移与淡入。200% 缩放和长型号不遮挡按钮。所有弹层保持焦点与读屏标题；所有公开外链保留可直接打开的 href。

## 5. 数据、文件边界与验证

类型由 `@wiki-forge/catalog` 导出；页面构建资料仅从 `@wiki-forge/build` 公开读取入口拿取。浏览器只拿第一页、站点、品类、品牌和公开库地址。数据库驱动和本机路径不进入客户端。

地基路只写主题、基础组件、共用布局与 Astro 配置；首页路只写首页、features/catalog/ 和其业务样式；详情路只写产品路由与详情组件；查询路只写 workers/ 和查询服务；主会话统一依赖、构建入口、验收与修复安排。

页面层：[首页](design/home.md)、[产品详情](design/product.md)。模块实现和真实验收结果回写上游模块文档。本文件记录实现规格，当前无截图完成结论。
