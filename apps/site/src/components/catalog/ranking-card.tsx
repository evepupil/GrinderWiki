import { displayInline } from "@/lib/catalog/display";
import { rankingHref, rankingTitle, type Ranking } from "@/lib/catalog/rankings";
import { productName } from "@/lib/catalog/specs";
import type { I18n } from "@/lib/i18n/translator";
import { ImageStrip } from "./image-strip";

/** 排行入口卡片：前三名的图并排，下面写榜单名和第一名（功能 10.5、16.1）。 */
export function RankingCard({ i18n, ranking }: { i18n: I18n; ranking: Ranking }) {
  const leader = ranking.entries[0];
  const leaderValue = leader ? displayInline(i18n, ranking.key, leader.product.specs[ranking.key]) : null;
  return (
    <article className="group relative">
      <ImageStrip products={ranking.entries.map((e) => e.product)} sizes="(min-width: 1024px) 120px, 30vw" />
      <h3 className="mt-3 text-[15px] leading-5 font-medium">
        <a href={rankingHref(i18n, ranking)} className="after:absolute after:inset-0 after:rounded-xl">
          {rankingTitle(i18n, ranking)}
        </a>
      </h3>
      {leader ? (
        <p className="truncate text-[15px] leading-5 text-muted-foreground tabular-nums">
          {i18n.t("rankings.leader", { name: productName(leader.product) })}
          {leaderValue ? ` · ${leaderValue}` : ""}
        </p>
      ) : null}
    </article>
  );
}
