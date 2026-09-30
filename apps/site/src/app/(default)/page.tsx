import { HomePage, homeMetadata } from "@/views/home-page";

// 首页（产品列表页）。页面内容在 src/views，英语（根目录）和其他语言（/de/…）共用。

export function generateMetadata() {
  return homeMetadata();
}

export default function Page() {
  return <HomePage />;
}
