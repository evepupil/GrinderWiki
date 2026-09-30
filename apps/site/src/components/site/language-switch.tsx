"use client";

import { Globe } from "lucide-react";
import { usePathname } from "next/navigation";
import type { MouseEvent } from "react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { localizePath, splitLocalePath } from "@/lib/i18n/paths";
import { useI18n } from "@/lib/i18n/provider";
import { cn } from "@/lib/utils";
import { menuContent, menuItem } from "./menu-styles";

// 语言切换（功能 13.5）：同一个页面换成另一种语言，网址只换前缀；页面上选的条件（网址问号后面的部分）带过去。

interface LanguageLink {
  code: string;
  label: string;
  href: string;
  current: boolean;
}

function useLanguageLinks(): LanguageLink[] {
  const i18n = useI18n();
  const pathname = usePathname();
  const config = i18n.site.config;
  const { path } = splitLocalePath(config, pathname);
  const withSlash = path.endsWith("/") ? path : `${path}/`;
  return config.locales.map((locale) => ({
    code: locale.code,
    label: locale.label,
    href: localizePath(config, locale.code, withSlash),
    current: locale.code === i18n.locale.code,
  }));
}

/**
 * 跳到另一种语言时带上当前页面的筛选、排序这些条件：点下去的那一刻把网址问号后面的部分接到链接上，
 * 浏览器照常跳转（各语言页面外框不同，本来就是整页打开）。
 */
function keepConditions(event: MouseEvent<HTMLAnchorElement>) {
  const { search, hash } = window.location;
  if (search === "" && hash === "") return;
  event.currentTarget.href = `${event.currentTarget.pathname}${search}${hash}`;
}

/** 顶栏的语言按钮：一个地球图标，点开列出各语言。 */
export function LanguageMenu({ className }: { className?: string }) {
  const i18n = useI18n();
  const links = useLanguageLinks();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={i18n.t("nav.language")}
        className={cn(
          "size-10 place-items-center rounded-full transition-colors hover:bg-muted data-[state=open]:bg-muted",
          className,
        )}
      >
        <Globe className="size-4" strokeWidth={2} aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={10} className={menuContent}>
        <DropdownMenuRadioGroup value={i18n.locale.code}>
          {links.map((link) => (
            <DropdownMenuRadioItem key={link.code} value={link.code} asChild className={menuItem}>
              <a href={link.href} hrefLang={link.code} lang={link.code} onClick={keepConditions}>
                {link.label}
              </a>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** 页脚的语言：只开一种语言时只写语言名；开了几种时点开可以换。 */
export function FooterLanguage() {
  const i18n = useI18n();
  const links = useLanguageLinks();
  const label = (
    <>
      <Globe className="size-4" strokeWidth={2} aria-hidden="true" />
      {i18n.locale.label}
    </>
  );
  if (links.length < 2) return <p className="flex items-center gap-2 font-medium">{label}</p>;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={i18n.t("nav.language")}
        className="-mx-2 flex items-center gap-2 rounded-lg px-2 py-1 font-medium transition-colors hover:bg-muted data-[state=open]:bg-muted"
      >
        {label}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" side="top" sideOffset={8} className={menuContent}>
        <DropdownMenuRadioGroup value={i18n.locale.code}>
          {links.map((link) => (
            <DropdownMenuRadioItem key={link.code} value={link.code} asChild className={menuItem}>
              <a href={link.href} hrefLang={link.code} lang={link.code} onClick={keepConditions}>
                {link.label}
              </a>
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
