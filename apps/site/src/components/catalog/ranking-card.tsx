import { displayInline } from "@/lib/catalog/display";
import { parameterDef } from "@/lib/catalog/parameters";
import { rankingHref, type Ranking } from "@/lib/catalog/rankings";
import { productName } from "@/lib/catalog/specs";
import { ImageStrip } from "./image-strip";

/** 排行入口卡片：前三名的图并排，下面写榜单名和第一名（功能 10.5、16.1）。 */
export function RankingCard({ ranking }: { ranking: Ranking }) {
  const leader = ranking.entries[0];
  const def = parameterDef(ranking.key);
  const leaderValue = leader && def ? displayInline(def, leader.product.specs[ranking.key]) : null;
  return (
    <article className="group relative">
      <ImageStrip products={ranking.entries.map((e) => e.product)} sizes="(min-width: 1024px) 120px, 30vw" />
      <h3 className="mt-3 text-[15px] leading-5 font-medium">
        <a href={rankingHref(ranking)} className="after:absolute after:inset-0 after:rounded-xl">
          {ranking.title}
        </a>
      </h3>
      {leader ? (
        <p className="truncate text-[15px] leading-5 text-muted-foreground tabular-nums">
          #1 {productName(leader.product)}
          {leaderValue ? ` · ${leaderValue}` : ""}
        </p>
      ) : null}
    </article>
  );
}
