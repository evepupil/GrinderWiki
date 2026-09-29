import type { Metadata } from "next";
import { RankingCard } from "@/components/catalog/ranking-card";
import { loadProducts } from "@/lib/catalog/data";
import { parameterDef } from "@/lib/catalog/parameters";
import { buildRankings } from "@/lib/catalog/rankings";

export const metadata: Metadata = {
  title: "Grinder rankings",
  description: "Coffee grinders ranked by burr size, weight, hopper capacity and grind speed.",
  alternates: { canonical: "/rankings/" },
};

/** 排行总览页（页面清单 5）：按参数分组列出全部单项排行。 */
export default function RankingsPage() {
  const rankings = buildRankings(loadProducts().filter((p) => p.availability === "available"));
  const keys = [...new Set(rankings.map((ranking) => ranking.key))];
  return (
    <div className="mx-auto max-w-[1168px] px-5 pt-6 pb-16 md:px-6">
      <h1 className="text-[26px] leading-tight font-semibold tracking-[-0.01em]">Rankings</h1>
      {keys.map((key) => (
        <section key={key} aria-labelledby={`rankings-${key}`} className="mt-10">
          <h2 id={`rankings-${key}`} className="text-xl font-semibold tracking-[-0.01em] md:text-[22px]">
            {parameterDef(key)?.label ?? key}
          </h2>
          <div className="mt-4 grid grid-cols-2 gap-x-4 gap-y-8 md:gap-x-5 lg:grid-cols-3">
            {rankings
              .filter((ranking) => ranking.key === key)
              .map((ranking) => (
                <RankingCard key={ranking.slug} ranking={ranking} />
              ))}
          </div>
        </section>
      ))}
    </div>
  );
}
