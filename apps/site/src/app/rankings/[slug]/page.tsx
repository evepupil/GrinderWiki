import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { RankingCard } from "@/components/catalog/ranking-card";
import { JsonLd } from "@/components/site/json-ld";
import { RankingList } from "@/features/rankings/ranking-list";
import { loadProducts } from "@/lib/catalog/data";
import { parameterDef } from "@/lib/catalog/parameters";
import { buildRankings, rankingHref, relatedRankings } from "@/lib/catalog/rankings";
import { productName } from "@/lib/catalog/specs";

export const dynamicParams = false;

function allRankings() {
  return buildRankings(loadProducts().filter((p) => p.availability === "available"));
}

export function generateStaticParams() {
  return allRankings().map((ranking) => ({ slug: ranking.slug }));
}

export async function generateMetadata({ params }: PageProps<"/rankings/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const ranking = allRankings().find((r) => r.slug === slug);
  if (ranking === undefined) return {};
  const leader = ranking.entries[0];
  return {
    title: ranking.title,
    description: `${ranking.entries.length} ${ranking.title.toLowerCase()}, from the manufacturers' specs${
      leader ? `. #1 is the ${productName(leader.product)}.` : "."
    }`,
    alternates: { canonical: rankingHref(ranking) },
  };
}

/** 单项排行页（页面清单 4）：榜单名、榜单、相关榜单。 */
export default async function RankingPage({ params }: PageProps<"/rankings/[slug]">) {
  const { slug } = await params;
  const rankings = allRankings();
  const ranking = rankings.find((r) => r.slug === slug) ?? notFound();
  const label = parameterDef(ranking.key)?.label.toLowerCase() ?? ranking.key;
  const related = relatedRankings(ranking, rankings);

  return (
    <div className="mx-auto max-w-[1168px] px-5 pt-6 pb-24 md:px-6">
      <JsonLd
        data={{
          "@type": "ItemList",
          name: ranking.title,
          itemListOrder: "https://schema.org/ItemListOrderAscending",
          itemListElement: ranking.entries.map((entry, index) => ({
            "@type": "ListItem",
            position: index + 1,
            name: productName(entry.product),
            url: `/grinders/${entry.product.slug}/`,
          })),
        }}
      />
      <nav aria-label="Breadcrumb" className="text-sm text-muted-foreground">
        <ol className="flex flex-wrap items-center gap-1.5">
          <li>
            <Link href="/rankings/" className="hover:text-foreground hover:underline">
              Rankings
            </Link>
          </li>
          <li aria-hidden="true">/</li>
          <li aria-current="page" className="text-foreground">
            {ranking.title}
          </li>
        </ol>
      </nav>
      <h1 className="mt-2 text-[26px] leading-tight font-semibold tracking-[-0.01em]">{ranking.title}</h1>
      <p className="mt-1 text-muted-foreground">
        {ranking.entries.length} grinders, ranked by {label}
      </p>
      <div className="max-w-4xl">
        <RankingList entries={ranking.entries} rankedKey={ranking.key} />
      </div>
      {related.length > 0 ? (
        <section aria-labelledby="related-rankings" className="mt-14">
          <h2 id="related-rankings" className="text-xl font-semibold tracking-[-0.01em] md:text-[22px]">
            More rankings
          </h2>
          <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-8 md:gap-x-5 lg:grid-cols-4">
            {related.map((r) => (
              <RankingCard key={r.slug} ranking={r} />
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
