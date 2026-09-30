import { BrandsPage, brandsMetadata } from "@/views/brands-page";

// 品牌列表页。页面内容在 src/views，英语（根目录）和其他语言（/de/…）共用。

export function generateMetadata() {
  return brandsMetadata();
}

export default function Page() {
  return <BrandsPage />;
}
