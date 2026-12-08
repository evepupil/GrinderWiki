import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { RankingCard } from "@/components/catalog/ranking-card";
import { JsonLd } from "@/components/site/json-ld";
import { RankingList } from "@/features/rankings/ranking-list";
import { loadProducts } from "@/lib/catalog/data";
import { paramName } from "@/lib/catalog/parameters";
import { buildRankings, rankingTitle, relatedRankings } from "@/lib/catalog/rankings";
import { productHref, productName } from "@/lib/catalog/specs";
import { shareImagePath } from "@/lib/publish/share-images";
import { breadcrumbList, itemList } from "@/lib/publish/structured-data";
import { getI18n } from "@/lib/site/load";
import { pageMetadata } from "./page-metadata";
import { slugParams } from "./static-params";

function allRankings() {
  return buildRankings(
    getI18n().site,
    loadProducts().filter((p) => p.availability === "available"),
  );
}

export function rankingParams() {
  return slugParams(allRankings().map((ranking) => ranking.slug));
}

export function rankingMetadata(locale: string | undefined, slug: string): Metadata {
  const i18n = getI18n(locale);
  const ranking = allRankings().find((r) => r.slug === slug);
  if (ranking === undefined) return {};
  const title = rankingTitle(i18n, ranking);
  const leader = ranking.entries[0];
  return pageMetadata(i18n, {
    title,
    description: i18n.t("meta.ranking.description", {
      count: ranking.entries.length,
      title: i18n.lower(title),
      hasLeader: leader ? "yes" : "no",
      leader: leader ? productName(leader.product) : "",
    }),
    path: `/rankings/${ranking.slug}/`,
    image: shareImagePath("ranking", ranking.slug),
    imageAlt: title,
  });
}

/** 单项排行页（页面清单 4）：榜单名、榜单、相关榜单。 */
export function RankingPage({ locale, slug }: { locale?: string; slug: string }) {
  const i18n = getI18n(locale);
  const rankings = allRankings();
  const ranking = rankings.find((r) => r.slug === slug) ?? notFound();
  const title = rankingTitle(i18n, ranking);
  const related = relatedRankings(ranking, rankings);

  return (
    <div className="mx-auto max-w-[1168px] px-5 pt-6 pb-24 md:px-6">
      <JsonLd
        data={{
          "@graph": [
            itemList(
              i18n,
              title,
              ranking.entries.map((entry) => ({
                name: productName(entry.product),
                path: productHref(i18n, entry.product),
              })),
              "ascending",
            ),
            breadcrumbList(i18n, [
              { name: i18n.t("rankings.heading"), path: i18n.path("/rankings/") },
              { name: title },
            ]),
          ],
        }}
      />
      <nav aria-label={i18n.t("common.breadcrumb")} className="text-sm text-muted-foreground">
        <ol className="flex flex-wrap items-center gap-1.5">
          <li>
            <Link href={i18n.path("/rankings/")} className="hover:text-foreground hover:underline">
              {i18n.t("rankings.heading")}
            </Link>
          </li>
          <li aria-hidden="true">/</li>
          <li aria-current="page" className="text-foreground">
            {title}
          </li>
        </ol>
      </nav>
      <h1 className="mt-2 text-[26px] leading-tight font-semibold tracking-[-0.01em]">{title}</h1>
      <p className="mt-1 text-muted-foreground">
        {i18n.t("rankings.subtitle", {
          count: ranking.entries.length,
          name: i18n.lower(paramName(i18n, ranking.key)),
        })}
      </p>
      <div className="max-w-4xl">
        <RankingList entries={ranking.entries} rankedKey={ranking.key} />
      </div>
      {related.length > 0 ? (
        <section aria-labelledby="related-rankings" className="mt-14">
          <h2 id="related-rankings" className="text-xl font-semibold tracking-[-0.01em] md:text-[22px]">
            {i18n.t("rankings.more")}
          </h2>
          <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-8 md:gap-x-5 lg:grid-cols-4">
            {related.map((r) => (
              <RankingCard key={r.slug} i18n={i18n} ranking={r} />
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
