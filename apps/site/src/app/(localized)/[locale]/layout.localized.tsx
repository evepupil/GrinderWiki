import type { ReactNode } from "react";
import { prefixedLocaleCodes } from "@/lib/site/load";
import { RootDocument, rootMetadata } from "@/views/root-document";

// 其他语言的页面外框：网址带语言前缀，例如 /de/specs/…（功能 13.1）。开哪几种语言看站点包的 site.json；
// 只开一种语言时不生成这套页面（见 next.config.ts），所以参数类型直接写出来，不依赖生成的路由类型。

type LocalizedLayoutProps = { children: ReactNode; params: Promise<{ locale: string }> };

export const dynamicParams = false;

export function generateStaticParams() {
  return prefixedLocaleCodes().map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: Omit<LocalizedLayoutProps, "children">) {
  return rootMetadata((await params).locale);
}

export default async function LocalizedLayout({ children, params }: LocalizedLayoutProps) {
  return <RootDocument locale={(await params).locale}>{children}</RootDocument>;
}
