import { CountryPage, countryMetadata, countryParams } from "@/views/country-page";

// 国家页。页面内容在 src/views，英语（根目录）和其他语言（/de/…）共用。

// 只开一种语言时不生成这套页面（见 next.config.ts），所以参数类型直接写出来，不依赖生成的路由类型。
type LocalizedProps = { params: Promise<{ locale: string; slug: string }> };

export const dynamicParams = false;

export function generateStaticParams() {
  return countryParams();
}

export async function generateMetadata({ params }: LocalizedProps) {
  const { locale, slug } = await params;
  return countryMetadata(locale, slug);
}

export default async function Page({ params }: LocalizedProps) {
  const { locale, slug } = await params;
  return <CountryPage locale={locale} slug={slug} />;
}
