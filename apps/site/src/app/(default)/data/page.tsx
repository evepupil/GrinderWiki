import { DataPage, dataMetadata } from "@/views/data-page";

// 数据页（整库下载）。页面内容在 src/views，英语（根目录）和其他语言（/de/…）共用。

export function generateMetadata() {
  return dataMetadata();
}

export default function Page() {
  return <DataPage />;
}
