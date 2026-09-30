import Link from "next/link";
import type { I18n } from "@/lib/i18n/translator";
import { LanguageMenu } from "./language-switch";
import { Logo } from "./logo";
import { MainMenu } from "./main-menu";
import { PrimaryNav } from "./primary-nav";
import { SearchPill, type SearchItem } from "./search-pill";

/**
 * 顶栏（功能 16.2），照 Airbnb：站标、主入口、胶囊搜索、语言和菜单。手机上只留搜索和菜单。
 * 各块两端对齐，空间有富余时平均分开；gap 只是最小间距，德语、法语这类字长的语言挤的时候才用得上。
 */
export function SiteHeader({ i18n, searchItems }: { i18n: I18n; searchItems: readonly SearchItem[] }) {
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background">
      <div className="mx-auto flex h-[72px] max-w-[1168px] items-center justify-between gap-3 px-5 md:h-20 md:gap-4 md:px-6">
        <Logo i18n={i18n} className="hidden shrink-0 md:flex" />
        <PrimaryNav className="hidden items-center gap-6 lg:flex" />
        {/* 搜索框地方不够时可以收窄（德语、法语的导航和按钮字长），顶栏不会被撑出屏幕。 */}
        <div className="min-w-0 flex-1 md:flex-initial">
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
