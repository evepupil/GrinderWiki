import { AboutPage, aboutMetadata } from "@/views/about-page";

// 关于页。页面内容在 src/views，英语（根目录）和其他语言（/de/…）共用。

export function generateMetadata() {
  return aboutMetadata();
}

export default function Page() {
  return <AboutPage />;
}
