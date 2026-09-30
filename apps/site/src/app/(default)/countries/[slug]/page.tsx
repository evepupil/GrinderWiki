import { CountryPage, countryMetadata, countryParams } from "@/views/country-page";

// 国家页。页面内容在 src/views，英语（根目录）和其他语言（/de/…）共用。

export const dynamicParams = false;

export function generateStaticParams() {
  return countryParams();
}

export async function generateMetadata({ params }: PageProps<"/countries/[slug]">) {
  return countryMetadata(undefined, (await params).slug);
}

export default async function Page({ params }: PageProps<"/countries/[slug]">) {
  return <CountryPage slug={(await params).slug} />;
}
