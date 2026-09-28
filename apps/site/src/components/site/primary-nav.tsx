"use client";

import { usePathname } from "next/navigation";

const TABS = [
  { href: "/", label: "Grinders" },
  { href: "/brands/", label: "Brands" },
  { href: "/glossary/", label: "Glossary" },
] as const;

/** 顶栏主入口（功能 16.2）：当前所在的一项加粗。 */
export function PrimaryNav({ className }: { className?: string }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Primary" className={className}>
      {TABS.map((tab) => (
        <a
          key={tab.href}
          href={tab.href}
          aria-current={pathname === tab.href || pathname === tab.href.replace(/\/$/, "") ? "page" : undefined}
          className="text-[15px] font-medium text-muted-foreground transition-colors hover:text-foreground aria-[current=page]:font-semibold aria-[current=page]:text-foreground"
        >
          {tab.label}
        </a>
      ))}
    </nav>
  );
}
