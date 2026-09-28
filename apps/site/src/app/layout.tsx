import type { Metadata } from "next";
import { Figtree } from "next/font/google";
import { SiteFooter } from "@/components/site/site-footer";
import { SiteHeader } from "@/components/site/site-header";
import type { SearchItem } from "@/components/site/search-pill";
import { TooltipProvider } from "@/components/ui/tooltip";
import { loadProducts } from "@/lib/catalog/data";
import { siteConfig } from "@/lib/site-config";
import "./globals.css";

// Airbnb 用自家的 Cereal 字体；Figtree 是气质最接近、可以免费使用的替代。
const figtree = Figtree({
  subsets: ["latin"],
  variable: "--font-figtree",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: `${siteConfig.name} · Coffee grinder specs`,
    template: `%s · ${siteConfig.name}`,
  },
  description:
    "Compare coffee grinder specs — burr size, weight, capacity and adjustment — with links to official sources.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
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

  return (
    <html lang="en" className={`${figtree.variable} antialiased`}>
      <body className="flex min-h-dvh flex-col">
        <TooltipProvider delayDuration={300}>
          <SiteHeader searchItems={searchItems} />
          <main className="flex-1">{children}</main>
          <SiteFooter />
        </TooltipProvider>
      </body>
    </html>
  );
}
