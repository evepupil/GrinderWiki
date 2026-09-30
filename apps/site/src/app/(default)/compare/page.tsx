import { ComparePage, compareMetadata } from "@/views/compare-page";

// 对比页。页面内容在 src/views，英语（根目录）和其他语言（/de/…）共用。

export function generateMetadata() {
  return compareMetadata();
}

export default function Page() {
  return <ComparePage />;
}
