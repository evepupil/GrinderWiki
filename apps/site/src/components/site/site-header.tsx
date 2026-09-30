import Link from "next/link";
import type { I18n } from "@/lib/i18n/translator";
import { LanguageMenu } from "./language-switch";
import { Logo } from "./logo";
import { MainMenu } from "./main-menu";
import { PrimaryNav } from "./primary-nav";
import { SearchPill, type SearchItem } from "./search-pill";

/** 顶栏（功能 16.2），照 Airbnb：站标、主入口、胶囊搜索、语言和菜单。手机上只留搜索和菜单。 */
export function SiteHeader({ i18n, searchItems }: { i18n: I18n; searchItems: readonly SearchItem[] }) {
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background">
      <div className="mx-auto flex h-[72px] max-w-[1168px] items-center justify-between gap-3 px-5 md:h-20 md:gap-6 md:px-6">
        <Logo i18n={i18n} className="hidden shrink-0 md:flex" />
        <PrimaryNav className="hidden items-center gap-6 lg:flex" />
        <div className="min-w-0 flex-1 md:flex-none">
          <SearchPill items={searchItems} />
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <Link
            href={i18n.path("/rankings/")}
            className="hidden h-10 items-center rounded-full px-4 text-sm font-medium transition-colors hover:bg-muted xl:inline-flex"
          >
            {i18n.t("nav.rankings")}
          </Link>
          <LanguageMenu className="hidden md:grid" />
          <MainMenu />
        </div>
      </div>
    </header>
  );
}
