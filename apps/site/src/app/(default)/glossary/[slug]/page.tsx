import { TermPage, termMetadata, termParams } from "@/views/term-page";

// 术语页。页面内容在 src/views，英语（根目录）和其他语言（/de/…）共用。

export const dynamicParams = false;

export function generateStaticParams() {
  return termParams();
}

export async function generateMetadata({ params }: PageProps<"/glossary/[slug]">) {
  return termMetadata(undefined, (await params).slug);
}

export default async function Page({ params }: PageProps<"/glossary/[slug]">) {
  return <TermPage slug={(await params).slug} />;
}
