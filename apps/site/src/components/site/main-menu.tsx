"use client";

import { Globe, Menu } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { siteConfig } from "@/lib/site-config";
import { cn } from "@/lib/utils";

const MENU_LINKS = [
  { href: "/", label: "All grinders" },
  { href: "/brands/", label: "Brands" },
  { href: "/glossary/", label: "Glossary" },
] as const;

const EXTRA_LINKS = [
  { href: "/rankings/", label: "Rankings" },
  { href: "/compare/", label: "Compare" },
] as const;

const menuContent = "w-60 rounded-2xl p-2 shadow-float";
const menuItem = "rounded-lg px-3 py-2.5 text-sm";

export function MainMenu() {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label="Main menu"
        className="grid size-10 place-items-center rounded-full border border-input bg-card transition-shadow hover:shadow-float data-[state=open]:shadow-float"
      >
        <Menu className="size-4" strokeWidth={2.25} aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={10} className={menuContent}>
        {MENU_LINKS.map((link) => (
          <DropdownMenuItem key={link.href} asChild className={cn(menuItem, "font-medium")}>
            <a href={link.href}>{link.label}</a>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator className="my-2" />
        {EXTRA_LINKS.map((link) => (
          <DropdownMenuItem key={link.href} asChild className={menuItem}>
            <a href={link.href}>{link.label}</a>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** 语言切换（功能 13.5）。英语先上线，其他语言开通后列在这里。 */
export function LanguageMenu({ className }: { className?: string }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label="Language"
        className={cn(
          "size-10 place-items-center rounded-full transition-colors hover:bg-muted data-[state=open]:bg-muted",
          className,
        )}
      >
        <Globe className="size-4" strokeWidth={2} aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={10} className={menuContent}>
        <DropdownMenuRadioGroup value={siteConfig.locale}>
          <DropdownMenuRadioItem value={siteConfig.locale} className={menuItem}>
            {siteConfig.languageLabel}
          </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
