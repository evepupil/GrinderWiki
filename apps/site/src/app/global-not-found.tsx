import { NotFoundPage } from "@/views/not-found-page";
import { RootDocument, rootMetadata } from "@/views/root-document";

// 全站统一的 404 页：英语和其他语言各有页面外框，找不到的网址都落到这里，用默认语言。

export function generateMetadata() {
  return rootMetadata();
}

export default function GlobalNotFound() {
  return (
    <RootDocument>
      <NotFoundPage />
    </RootDocument>
  );
}
