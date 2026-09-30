import { Search } from "lucide-react";
import { getI18n } from "@/lib/site/load";

/** 404 页（页面清单 10）：一句话、搜索框和几个主入口。全站只有一个，用默认语言。 */
export function NotFoundPage() {
  const i18n = getI18n();
  const links = [
    { href: "/", label: i18n.t("nav.allProducts") },
    { href: "/brands/", label: i18n.t("nav.brands") },
    { href: "/rankings/", label: i18n.t("nav.rankings") },
    { href: "/glossary/", label: i18n.t("nav.glossary") },
    { href: "/compare/", label: i18n.t("meta.compare.title") },
  ];
  const searchLabel = i18n.t("search.label");
  return (
    <div className="mx-auto max-w-[1168px] px-5 pt-16 pb-24 md:px-6 md:pt-24">
      <p className="text-sm font-semibold text-muted-foreground">{i18n.t("notFound.code")}</p>
      <h1 className="mt-2 text-[32px] leading-tight font-semibold tracking-[-0.015em]">{i18n.t("notFound.title")}</h1>
      <form
        action={i18n.path("/")}
        method="get"
        role="search"
        className="mt-8 flex h-12 w-full max-w-md items-center gap-3 rounded-full border border-input bg-card pr-1.5 pl-5 shadow-pill"
      >
        <Search className="size-4 shrink-0" strokeWidth={2.5} aria-hidden="true" />
        <input
          name="q"
          type="search"
          placeholder={searchLabel}
          aria-label={searchLabel}
          className="h-full min-w-0 flex-1 bg-transparent text-sm focus-visible:outline-none [&::-webkit-search-cancel-button]:hidden"
        />
        <button
          type="submit"
          className="h-9 rounded-full bg-brand px-4 text-sm font-semibold text-brand-foreground transition hover:brightness-95"
        >
          {i18n.t("search.submit")}
        </button>
      </form>
      <nav aria-label={i18n.t("notFound.links")} className="mt-10">
        <p className="font-semibold">{i18n.t("notFound.headTo")}</p>
        <ul className="mt-3 flex flex-wrap gap-2">
          {links.map((link) => (
            <li key={link.href}>
              <a
                href={i18n.path(link.href)}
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
