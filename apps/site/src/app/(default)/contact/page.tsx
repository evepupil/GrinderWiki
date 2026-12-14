import { ContactPage, contactMetadata } from "@/views/contact-page";

// 联系页。页面内容在 src/views，英语（根目录）和其他语言（/de/…）共用。

export function generateMetadata() {
  return contactMetadata();
}

export default function Page() {
  return <ContactPage />;
}
