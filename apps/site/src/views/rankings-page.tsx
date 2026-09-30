import type { Metadata } from "next";
import { RankingCard } from "@/components/catalog/ranking-card";
import { JsonLd } from "@/components/site/json-ld";
import { loadProducts } from "@/lib/catalog/data";
import { paramName } from "@/lib/catalog/parameters";
import { buildRankings, rankingHref, rankingTitle } from "@/lib/catalog/rankings";
import { itemList } from "@/lib/publish/structured-data";
import { getI18n } from "@/lib/site/load";
import { pageMetadata } from "./page-metadata";

export function rankingsMetadata(locale?: string): Metadata {
  const i18n = getI18n(locale);
  return pageMetadata(i18n, {
    title: i18n.t("meta.rankings.title"),
    description: i18n.t("meta.rankings.description"),
    path: "/rankings/",
  });
}

/** 排行总览页（页面清单 5）：按参数分组列出全部单项排行。 */
export function RankingsPage({ locale }: { locale?: string }) {
  const i18n = getI18n(locale);
  const rankings = buildRankings(
    i18n.site,
    loadProducts().filter((p) => p.availability === "available"),
  );
  const keys = [...new Set(rankings.map((ranking) => ranking.key))];
  return (
    <div className="mx-auto max-w-[1168px] px-5 pt-6 pb-16 md:px-6">
      <JsonLd
        data={itemList(
          i18n,
          i18n.t("rankings.heading"),
          rankings.map((ranking) => ({ name: rankingTitle(i18n, ranking), path: rankingHref(i18n, ranking) })),
        )}
      />
      <h1 className="text-[26px] leading-tight font-semibold tracking-[-0.01em]">{i18n.t("rankings.heading")}</h1>
      {keys.map((key) => (
        <section key={key} aria-labelledby={`rankings-${key}`} className="mt-10">
          <h2 id={`rankings-${key}`} className="text-xl font-semibold tracking-[-0.01em] md:text-[22px]">
            {paramName(i18n, key)}
          </h2>
          <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-8 md:gap-x-5 lg:grid-cols-3">
            {rankings
              .filter((ranking) => ranking.key === key)
              .map((ranking) => (
                <RankingCard key={ranking.slug} i18n={i18n} ranking={ranking} />
              ))}
          </div>
        </section>
      ))}
    </div>
  );
}
