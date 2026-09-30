import { ProductPage, productMetadata, productParams } from "@/views/product-page";

// 产品页：每款产品一个静态页面，网址只认已生成的这些。页面内容在 src/views，英语（根目录）和其他语言（/de/…）共用。

export const dynamicParams = false;

export function generateStaticParams() {
  return productParams();
}

export async function generateMetadata({ params }: PageProps<"/specs/[slug]">) {
  return productMetadata(undefined, (await params).slug);
}

export default async function Page({ params }: PageProps<"/specs/[slug]">) {
  return <ProductPage slug={(await params).slug} />;
}
