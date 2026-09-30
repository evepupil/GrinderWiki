import { GlossaryPage, glossaryMetadata } from "@/views/glossary-page";

// 术语总表。页面内容在 src/views，英语（根目录）和其他语言（/de/…）共用。

export function generateMetadata() {
  return glossaryMetadata();
}

export default function Page() {
  return <GlossaryPage />;
}
