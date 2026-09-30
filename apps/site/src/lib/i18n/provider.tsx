"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { createSiteModel } from "@/lib/site/model";
import type { ClientSiteProps } from "@/lib/site/load";
import { localeByCode } from "./paths";
import { createI18n, type I18n } from "./translator";

// 浏览器端的站点和文字：页面外框把站点配置和这种语言的文字交进来，
// 各个会动的界面（筛选、排序、对比……）用 useI18n() 取，写出的文字和构建时一致。

const I18nContext = createContext<I18n | null>(null);

export function SiteProvider({ spec, locale, messages, children }: ClientSiteProps & { children: ReactNode }) {
  const i18n = useMemo(() => {
    const site = createSiteModel(spec);
    return createI18n({ site, locale: localeByCode(site.config, locale), messages });
  }, [spec, locale, messages]);
  return <I18nContext value={i18n}>{children}</I18nContext>;
}

export function useI18n(): I18n {
  const i18n = useContext(I18nContext);
  if (i18n === null) throw new Error("useI18n() 要在 SiteProvider 里面用");
  return i18n;
}
