import { ProductPage, productMetadata, productParams } from "@/views/product-page";

// 产品页：每款产品一个静态页面，网址只认已生成的这些。页面内容在 src/views，英语（根目录）和其他语言（/de/…）共用。

// 只开一种语言时不生成这套页面（见 next.config.ts），所以参数类型直接写出来，不依赖生成的路由类型。
type LocalizedProps = { params: Promise<{ locale: string; slug: string }> };

export const dynamicParams = false;

export function generateStaticParams() {
  return productParams();
}

export async function generateMetadata({ params }: LocalizedProps) {
  const { locale, slug } = await params;
  return productMetadata(locale, slug);
}

export default async function Page({ params }: LocalizedProps) {
  const { locale, slug } = await params;
  return <ProductPage locale={locale} slug={slug} />;
}
