import { BrandPage, brandMetadata, brandParams } from "@/views/brand-page";

// 品牌页。页面内容在 src/views，英语（根目录）和其他语言（/de/…）共用。

export const dynamicParams = false;

export function generateStaticParams() {
  return brandParams();
}

export async function generateMetadata({ params }: PageProps<"/brands/[slug]">) {
  return brandMetadata(undefined, (await params).slug);
}

export default async function Page({ params }: PageProps<"/brands/[slug]">) {
  return <BrandPage slug={(await params).slug} />;
}
