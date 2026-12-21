// 收数据、入库、导出共用的数据形状。浏览器和本机都能用，不含任何读写。

/** 品类定义里的规范单位；苦工交来的原文单位入库前会换算成这些。 */
export type Unit = "mm" | "g" | "W" | "rpm" | "g/s" | "V" | "Hz" | "USD" | "JPY" | "count" | "year" | "month" | null;
export type Availability = "available" | "discontinued" | "unknown";
/**
 * 来源类别：official 厂商官网、官方商店、说明书；retailer 大零售商页面；press 官方新闻稿和发布报道；
 * review 站点名单里的测评站（只用于参数值，品类定义开了才收，功能 1.5）。
 */
export type SourceKind = "official" | "retailer" | "press" | "review";
export type ParameterValue = string | number | boolean | readonly string[] | NumericRange;

export interface NumericRange {
  readonly min: number;
  readonly max: number;
}

export interface SourceEvidence {
  readonly url: string;
  readonly title: string;
  readonly retrievedAt: string;
  /** 页面上的原话，逐字摘录，不改写。 */
  readonly excerpt: string;
  readonly kind: SourceKind;
}

export interface ProductFact {
  readonly value: ParameterValue;
  readonly unit: Unit;
  readonly sources: readonly SourceEvidence[];
}

/** 几个来源说法不一的参数：候选值都留着，这一项先不上网站。 */
export interface UnresolvedFact {
  readonly key: string;
  readonly candidates: readonly ProductFact[];
}

export interface ParameterDefinition {
  readonly key: string;
  readonly label: string;
  readonly description: string;
  readonly group: string;
  readonly type: "number" | "text" | "boolean" | "enum" | "multiselect";
  readonly unit: Unit;
  readonly options: readonly string[];
  readonly sortable: boolean;
  readonly preferredDirection?: "lower" | "higher";
  /** 文字参数的格式要求：url 必须是网址；country 必须是两位国家代码。 */
  readonly format?: "url" | "country";
}

/** 场景快捷筛选套用的条件（功能 7.8）。 */
export interface ScenarioQuery {
  readonly ranges?: Readonly<Record<string, { readonly min?: number | undefined; readonly max?: number | undefined }>>;
  readonly selections?: Readonly<Record<string, readonly string[]>>;
  readonly flags?: Readonly<Record<string, boolean>>;
}

export interface CatalogScenario {
  readonly id: string;
  readonly label: string;
  readonly query: ScenarioQuery;
}

/** 一个站的品类数据结构（功能 15.1）：收哪些参数、单位、分组、上网站的最低要求。 */
export interface CategoryDefinition {
  readonly id: string;
  readonly schemaVersion: 1;
  readonly name: string;
  readonly productName?: string;
  readonly productNamePlural?: string;
  readonly groups: readonly { readonly key: string; readonly label: string }[];
  readonly parameters: readonly ParameterDefinition[];
  readonly listFields: readonly string[];
  readonly requiredFields: readonly string[];
  readonly minimumFacts: number;
  readonly scenarios?: readonly CatalogScenario[];
  /** 找品牌时按哪几条产品线记品牌做什么（磨豆机是 electric、manual）；不写时随便写。 */
  readonly brandSegments?: readonly string[];
  /**
   * 每款要不要交「在目标市场能买到」的证明、找品牌时要不要写美国市场（功能 1.6）。
   * 不写算要（磨豆机站收美国市场的型号）；不按市场筛商品的站写 false。
   */
  readonly requireMarketEvidence?: boolean;
  /**
   * 参数值能用哪些来源类别（功能 1.5），必须有 official。不写是 official、retailer、press；
   * 要用测评站补官网没写的参数的站加上 review。
   */
  readonly sourceKinds?: readonly SourceKind[];
}

/** 网站开的一种语言（功能 13.1、13.7）。 */
export interface SiteLocale {
  /** 网址前缀，例如 de；默认语言不加前缀。 */
  readonly code: string;
  /** 标准语言标签，例如 de-DE。 */
  readonly tag: string;
  /** 语言切换里显示的名字，例如 Deutsch。 */
  readonly label: string;
  /** us：美国习惯单位、括号带公制；metric：只显示公制。 */
  readonly units: "us" | "metric";
  /** 发布到线上时带不带这种语言（功能 13.2）；不写算带。本机预览总是全部语言都有。 */
  readonly published?: boolean;
}

export interface SiteConfig {
  readonly id: string;
  readonly name: string;
  readonly origin: string | null;
  readonly contactEmail: string | null;
  readonly accentColor: string;
  readonly accentColorDark: string;
  readonly adsEnabled: boolean;
  readonly defaultLocale: string;
  readonly locales: readonly SiteLocale[];
  /** 发布到 Cloudflare Workers 的名字，也是临时网址 <名字>.<账号子域>.workers.dev 的前缀；不发布的站不写。 */
  readonly workerName?: string;
  /** 第一次打开时先确认已满 18 岁（功能 16.10）；不写算不要。 */
  readonly ageGate?: boolean;
  /** 数据集发布到的 GitHub 仓库（格式：用户名/仓库名）；不写时不触发数据集发布。 */
  readonly githubRepo?: string;
  /** Google Analytics 4 衡量 ID（格式：G-XXXXXXXXXX）；不写时不加载 GA4。 */
  readonly gaMeasurementId?: string;
}

export interface ImageInput {
  /** 相对资料文件所在目录的路径，或本机绝对路径。 */
  readonly path: string;
  readonly alt: string;
  readonly source: SourceEvidence;
}

/** 同系列、上一代、同型号其他版本（功能 6.7、6.9、10.4）；官方或新闻稿明确说了才填。 */
export interface ProductRelations {
  readonly series: string | null;
  readonly family: string | null;
  readonly previousSlug: string | null;
  readonly variantSlugs: readonly string[];
  readonly source: SourceEvidence;
}

export interface ProductInput {
  readonly slug: string;
  readonly brand: string;
  readonly model: string;
  readonly aliases: readonly string[];
  readonly officialUrl: string;
  /** 证明这款在目标市场（磨豆机站是美国）卖过或在卖的来源；品类定义不要求时为空。 */
  readonly marketEvidence: SourceEvidence | null;
  readonly availability: Availability;
  readonly availabilitySource: SourceEvidence | null;
  readonly facts: Readonly<Record<string, ProductFact>>;
  readonly unresolvedFacts: readonly UnresolvedFact[];
  readonly images: readonly ImageInput[];
  readonly relations: ProductRelations | null;
}

export interface StoredImage {
  readonly bytes: Uint8Array;
  readonly mimeType: "image/jpeg" | "image/png" | "image/webp" | "image/avif";
  readonly sha256: string;
  readonly width: number;
  readonly height: number;
  readonly alt: string;
  readonly source: SourceEvidence;
}

export interface StoredProduct extends Omit<ProductInput, "images"> {
  readonly images: readonly StoredImage[];
}

/** 入库保存的品牌资料。 */
export interface BrandRecord {
  readonly name: string;
  readonly website: string;
  /** 品牌总部（创立）所在国家的两位代码，例如 DE；没有可靠来源时为空。 */
  readonly country: string | null;
  readonly source: SourceEvidence;
}

/** 品牌标志图的一张：path 相对资料文件所在目录；source 写图所在的官方页面。 */
export interface BrandImageInput {
  readonly path: string;
  readonly source: SourceEvidence;
}

/** 主库里的品牌标志图；矢量标志原样存，导出网站时再转成普通图片。 */
export interface StoredBrandImage {
  readonly bytes: Uint8Array;
  readonly mimeType: StoredImage["mimeType"] | "image/svg+xml";
  readonly sha256: string;
  readonly width: number;
  readonly height: number;
  readonly source: SourceEvidence;
}

/** 第 1 步「找品牌」交回的一条：品牌资料之外，还带给下一步用的目录页和美国销售情况。 */
export interface BrandListEntry extends BrandRecord {
  readonly catalogUrl: string | null;
  /** 品牌做哪几条产品线，取值来自品类定义的 brandSegments。 */
  readonly segments: readonly string[];
  /** 美国能不能买到；品类定义不要求市场证明时可以不写，为空。 */
  readonly usMarket: "yes" | "no" | "unknown" | null;
  readonly notes: string | null;
  /** 横版标志（品牌名的正式写法）。 */
  readonly logo: BrandImageInput | null;
  /** 方形小图标（官网的站点图标）。 */
  readonly icon: BrandImageInput | null;
}

/** 给已有品牌补标志图的一条。 */
export interface BrandLogoEntry {
  readonly brand: string;
  readonly logo: BrandImageInput | null;
  readonly icon: BrandImageInput | null;
  readonly notes: string | null;
}

export interface BrandLogoList {
  readonly kind: "logos";
  readonly logos: readonly BrandLogoEntry[];
}

export interface BrandList {
  readonly kind: "brands";
  readonly brands: readonly BrandListEntry[];
}

/** 第 2 步「列型号」交回的一条。 */
export interface ModelListEntry {
  readonly model: string;
  readonly slug: string;
  readonly officialUrl: string;
  readonly availability: Availability;
  readonly notes: string | null;
}

export interface ModelList {
  readonly kind: "models";
  readonly brand: string;
  readonly models: readonly ModelListEntry[];
  readonly sources: readonly SourceEvidence[];
}
