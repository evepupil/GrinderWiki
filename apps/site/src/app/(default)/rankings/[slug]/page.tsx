import { RankingPage, rankingMetadata, rankingParams } from "@/views/ranking-page";

// 单项排行页。页面内容在 src/views，英语（根目录）和其他语言（/de/…）共用。

export const dynamicParams = false;

export function generateStaticParams() {
  return rankingParams();
}

export async function generateMetadata({ params }: PageProps<"/rankings/[slug]">) {
  return rankingMetadata(undefined, (await params).slug);
}

export default async function Page({ params }: PageProps<"/rankings/[slug]">) {
  return <RankingPage slug={(await params).slug} />;
}
