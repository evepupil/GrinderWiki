import { RootDocument, rootMetadata } from "@/views/root-document";

// 默认语言（英语站是英语）的页面外框：网址在根目录，例如 /specs/…。

export function generateMetadata() {
  return rootMetadata();
}

export default function RootLayout({ children }: LayoutProps<"/">) {
  return <RootDocument>{children}</RootDocument>;
}
