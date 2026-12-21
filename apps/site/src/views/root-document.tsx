import type { Metadata } from "next";
import { Figtree } from "next/font/google";
import type { CSSProperties, ReactNode } from "react";
import { AGE_GATE_SCRIPT, AgeGate } from "@/components/site/age-gate";
import { SiteFooter } from "@/components/site/site-footer";
import { SiteHeader } from "@/components/site/site-header";
import type { SearchItem } from "@/components/site/search-pill";
import { TooltipProvider } from "@/components/ui/tooltip";
import { loadProducts } from "@/lib/catalog/data";
import { SiteProvider } from "@/lib/i18n/provider";
import { gaInitScript, gaScriptUrl } from "@/lib/site/analytics";
import { clientSiteProps, getI18n } from "@/lib/site/load";
import "@/app/globals.css";

// 每种语言的页面外框：<html lang>、站点主色、顶栏、页脚，以及送进浏览器的站点配置和文字。
// 英语页（根目录）和其他语言页（/de/…）各有一个根布局，都用这一份。

// Airbnb 用自家的 Cereal 字体；Figtree 是气质最接近、可以免费使用的替代。
// 日文这类 Figtree 没有的字，按 globals.css 里的语言字体表退回系统字体。
const figtree = Figtree({
  subsets: ["latin", "latin-ext"],
  variable: "--font-figtree",
  display: "swap",
});

export function rootMetadata(locale?: string): Metadata {
  const i18n = getI18n(locale);
  const origin = i18n.site.config.origin;
  return {
    ...(origin === null ? {} : { metadataBase: new URL(origin) }),
    title: { default: i18n.t("meta.home.title"), template: i18n.t("meta.titleTemplate") },
    description: i18n.t("meta.home.description"),
    icons: { icon: { url: "/icon.svg", type: "image/svg+xml" } },
  };
}

export function RootDocument({ locale, children }: { locale?: string; children: ReactNode }) {
  const i18n = getI18n(locale);
  const config = i18n.site.config;
  // 顶栏搜索只带品牌、型号、别名和图片地址，不把整份参数送进浏览器。
  // 和列表默认一致，只提示在售的型号（功能 7.7）。
  const searchItems: SearchItem[] = loadProducts()
    .filter((p) => p.availability === "available")
    .map((p) => ({
      slug: p.slug,
      brand: p.brand,
      model: p.model,
      aliases: p.aliases,
      image: p.image?.src ?? null,
    }));
  // 站点主色写在 html 上，globals.css 里的 --brand 取它（深色主题取深色那个）。
  const accent = { "--site-accent": config.accentColor, "--site-accent-dark": config.accentColorDark } as CSSProperties;

  // 年龄确认（功能 16.10）：小脚本会在 <html> 上加 data-age-gate，开了的站让 React 接管时不计较这一处不同。
  const ageGate = config.ageGate === true;
  const gaMeasurementId = config.gaMeasurementId;

  return (
    <html
      lang={i18n.locale.code}
      className={`${figtree.variable} antialiased`}
      style={accent}
      suppressHydrationWarning={ageGate}
    >
      {gaMeasurementId === undefined ? null : (
        // eslint-disable-next-line @next/next/no-head-element -- App Router 根文档由两套 layout 共用，不能用 Pages Router 的 next/head。
        <head>
          <script async src={gaScriptUrl(gaMeasurementId)} />
          <script dangerouslySetInnerHTML={{ __html: gaInitScript(gaMeasurementId, config.origin) }} />
        </head>
      )}
      <body className="flex min-h-dvh flex-col">
        {ageGate ? (
          <>
            {/* 先判断要不要问，再放遮罩，最后才是页面：没确认过的访客第一帧就被盖住。 */}
            <script dangerouslySetInnerHTML={{ __html: AGE_GATE_SCRIPT }} />
            <AgeGate
              title={i18n.t("ageGate.title")}
              body={i18n.t("ageGate.body")}
              confirm={i18n.t("ageGate.confirm")}
              leave={i18n.t("ageGate.leave")}
            />
          </>
        ) : null}
        <SiteProvider {...clientSiteProps(i18n.locale.code)}>
          <TooltipProvider delayDuration={300}>
            <SiteHeader i18n={i18n} searchItems={searchItems} />
            <main className="flex-1">{children}</main>
            <SiteFooter i18n={i18n} />
          </TooltipProvider>
        </SiteProvider>
      </body>
    </html>
  );
}
