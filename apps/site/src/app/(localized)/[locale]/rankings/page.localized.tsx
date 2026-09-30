import { RankingsPage, rankingsMetadata } from "@/views/rankings-page";

// 排行总览页。页面内容在 src/views，英语（根目录）和其他语言（/de/…）共用。

// 只开一种语言时不生成这套页面（见 next.config.ts），所以参数类型直接写出来，不依赖生成的路由类型。
type LocalizedProps = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: LocalizedProps) {
  return rankingsMetadata((await params).locale);
}

export default async function Page({ params }: LocalizedProps) {
  return <RankingsPage locale={(await params).locale} />;
}
