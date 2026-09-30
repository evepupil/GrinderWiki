import type { Metadata } from "next";
import { languageAlternates } from "@/lib/i18n/paths";
import type { I18n } from "@/lib/i18n/translator";
import { SHARE_IMAGE_SIZE, shareImagePath } from "@/lib/publish/share-images";

/**
 * 每个页面给搜索引擎和社交平台的标题、摘要和网址（功能 12.6、16.5）：canonical 指向这种语言自己的网址，
 * 开了几种语言时再写上各语言版本的网址（hreflang，功能 13.6）；分享卡片带标题、摘要和预览图。
 * path 是不带语言前缀的网址；image 是预览图在网站上的路径，不写时用整站的那张。
 * 网址都写成路径，由页面外框的 metadataBase（站点的正式域名）补成完整网址；还没定域名时不写预览图。
 */
export function pageMetadata(
  i18n: I18n,
  {
    title,
    description,
    path,
    image = shareImagePath("site"),
    imageAlt,
    noindex = false,
    formats,
  }: {
    title?: string;
    description: string;
    path: string;
    image?: string;
    imageAlt?: string;
    /** 内容在浏览器里按网址才出来的页面（对比页），不让搜索引擎收录，链接照样跟。 */
    noindex?: boolean;
    /** 同一内容的其他格式：文件类型 → 路径，例如产品的 JSON 和纯文字版（GEO）。 */
    formats?: Readonly<Record<string, string>>;
  },
): Metadata {
  const config = i18n.site.config;
  const languages = languageAlternates(config, path);
  const url = i18n.path(path);
  const shareTitle = title ?? i18n.t("meta.home.title");
  const images =
    config.origin === null
      ? undefined
      : [{ url: image, ...SHARE_IMAGE_SIZE, alt: imageAlt ?? shareTitle, type: "image/png" }];
  return {
    ...(title === undefined ? {} : { title }),
    description,
    alternates: {
      canonical: url,
      ...(languages ? { languages } : {}),
      ...(formats ? { types: { ...formats } } : {}),
    },
    ...(noindex ? { robots: { index: false, follow: true } } : {}),
    openGraph: {
      type: "website",
      siteName: config.name,
      title: shareTitle,
      description,
      url,
      locale: i18n.locale.tag.replace("-", "_"),
      ...(images ? { images } : {}),
    },
    twitter: {
      card: images ? "summary_large_image" : "summary",
      title: shareTitle,
      description,
      ...(images ? { images: images.map((item) => item.url) } : {}),
    },
  };
}
