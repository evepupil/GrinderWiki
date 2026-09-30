import { BrandPage, brandMetadata, brandParams } from "@/views/brand-page";

// 品牌页。页面内容在 src/views，英语（根目录）和其他语言（/de/…）共用。

// 只开一种语言时不生成这套页面（见 next.config.ts），所以参数类型直接写出来，不依赖生成的路由类型。
type LocalizedProps = { params: Promise<{ locale: string; slug: string }> };

export const dynamicParams = false;

export function generateStaticParams() {
  return brandParams();
}

export async function generateMetadata({ params }: LocalizedProps) {
  const { locale, slug } = await params;
  return brandMetadata(locale, slug);
}

export default async function Page({ params }: LocalizedProps) {
  const { locale, slug } = await params;
  return <BrandPage locale={locale} slug={slug} />;
}
