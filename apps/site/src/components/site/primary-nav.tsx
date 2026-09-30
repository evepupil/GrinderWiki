"use client";

import { usePathname } from "next/navigation";
import { splitLocalePath } from "@/lib/i18n/paths";
import { useI18n } from "@/lib/i18n/provider";

/** 产品页和对比页也算在「产品」下，国家页算在「品牌」下（面包屑也是品牌 / 国家）。 */
function isCurrent(path: string, href: string): boolean {
  if (href === "/") return path === "/" || path.startsWith("/specs") || path.startsWith("/compare");
  if (href === "/brands/") return path.startsWith(href) || path.startsWith("/countries/");
  return path.startsWith(href);
}

/** 顶栏主入口（功能 16.2）：当前所在的一项加粗。 */
export function PrimaryNav({ className }: { className?: string }) {
  const i18n = useI18n();
  const { path } = splitLocalePath(i18n.site.config, usePathname());
  const tabs = [
    { href: "/", label: i18n.t("nav.products") },
    { href: "/brands/", label: i18n.t("nav.brands") },
    { href: "/glossary/", label: i18n.t("nav.glossary") },
  ];
  return (
    <nav aria-label={i18n.t("nav.primary")} className={className}>
      {tabs.map((tab) => (
        <a
          key={tab.href}
          href={i18n.path(tab.href)}
          aria-current={isCurrent(path, tab.href) ? "page" : undefined}
          className="text-[15px] font-medium whitespace-nowrap text-muted-foreground transition-colors hover:text-foreground aria-[current=page]:font-semibold aria-[current=page]:text-foreground"
        >
          {tab.label}
        </a>
      ))}
    </nav>
  );
}
