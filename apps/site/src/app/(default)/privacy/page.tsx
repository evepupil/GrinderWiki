import { PrivacyPage, privacyMetadata } from "@/views/privacy-page";

// 隐私页。页面内容在 src/views，英语（根目录）和其他语言（/de/…）共用。

export function generateMetadata() {
  return privacyMetadata();
}

export default function Page() {
  return <PrivacyPage />;
}
