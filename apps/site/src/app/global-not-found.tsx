import { Search } from "lucide-react";

const LINKS = [
  { href: "/", label: "All grinders" },
  { href: "/brands/", label: "Brands" },
  { href: "/rankings/", label: "Rankings" },
  { href: "/glossary/", label: "Glossary" },
  { href: "/compare/", label: "Compare grinders" },
] as const;

/** 404 页（页面清单 10）：一句话、搜索框和几个主入口。静态导出时生成 404.html。 */
export default function NotFound() {
  return (
    <div className="mx-auto max-w-[1168px] px-5 pt-16 pb-24 md:px-6 md:pt-24">
      <p className="text-sm font-semibold text-muted-foreground">Error 404</p>
      <h1 className="mt-2 text-[32px] leading-tight font-semibold tracking-[-0.015em]">We can’t find that page</h1>
      <form
        action="/"
        method="get"
        role="search"
        className="mt-8 flex h-12 w-full max-w-md items-center gap-3 rounded-full border border-input bg-card pr-1.5 pl-5 shadow-pill"
      >
        <Search className="size-4 shrink-0" strokeWidth={2.5} aria-hidden="true" />
        <input
          name="q"
          type="search"
          placeholder="Search grinders"
          aria-label="Search grinders"
          className="h-full min-w-0 flex-1 bg-transparent text-sm focus-visible:outline-none [&::-webkit-search-cancel-button]:hidden"
        />
        <button
          type="submit"
          className="h-9 rounded-full bg-brand px-4 text-sm font-semibold text-brand-foreground transition hover:brightness-95"
        >
          Search
        </button>
      </form>
      <nav aria-label="Helpful links" className="mt-10">
        <p className="font-semibold">Or head to</p>
        <ul className="mt-3 flex flex-wrap gap-2">
          {LINKS.map((link) => (
            <li key={link.href}>
              <a
                href={link.href}
                className="flex h-10 items-center rounded-full border border-input bg-card px-4 text-sm font-medium transition hover:border-foreground"
              >
                {link.label}
              </a>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
