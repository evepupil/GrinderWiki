import { RankingsPage, rankingsMetadata } from "@/views/rankings-page";

// 排行总览页。页面内容在 src/views，英语（根目录）和其他语言（/de/…）共用。

export function generateMetadata() {
  return rankingsMetadata();
}

export default function Page() {
  return <RankingsPage />;
}
