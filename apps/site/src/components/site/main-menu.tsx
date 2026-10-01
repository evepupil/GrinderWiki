"use client";

import { Menu } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useI18n } from "@/lib/i18n/provider";
import { cn } from "@/lib/utils";
import { menuContent, menuItem } from "./menu-styles";

export function MainMenu() {
  const i18n = useI18n();
  const main = [
    { href: "/", label: i18n.t("nav.allProducts") },
    { href: "/brands/", label: i18n.t("nav.brands") },
    { href: "/glossary/", label: i18n.t("nav.glossary") },
  ];
  const extra = [
    { href: "/rankings/", label: i18n.t("nav.rankings") },
    { href: "/compare/", label: i18n.t("nav.compare") },
    { href: "/about/", label: i18n.t("nav.about") },
    { href: "/data/", label: i18n.t("nav.data") },
  ];
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={i18n.t("nav.mainMenu")}
        className="grid size-10 place-items-center rounded-full border border-input bg-card transition-shadow hover:shadow-float data-[state=open]:shadow-float"
      >
        <Menu className="size-4" strokeWidth={2.25} aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={10} className={menuContent}>
        {main.map((link) => (
          <DropdownMenuItem key={link.href} asChild className={cn(menuItem, "font-medium")}>
            <a href={i18n.path(link.href)}>{link.label}</a>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator className="my-2" />
        {extra.map((link) => (
          <DropdownMenuItem key={link.href} asChild className={menuItem}>
            <a href={i18n.path(link.href)}>{link.label}</a>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
