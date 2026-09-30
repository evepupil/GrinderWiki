// 分享卡片的预览图（功能 16.5）：链接发到社交平台、聊天软件时显示的那张图。
// 产品、品牌、单项排行各有自己的图，其他页面用整站的一张；构建完成后由 scripts/publish-files.tsx 统一生成，
// 页面头里的 og:image 按同一套路径写，发布前体检会确认每张图都在。

export const SHARE_IMAGE_SIZE = { width: 1200, height: 630 } as const;

export type ShareImageKind = "site" | "product" | "brand" | "ranking";

/** 预览图在网站上的路径，例如 /share/specs/baratza-encore.png。 */
export function shareImagePath(kind: ShareImageKind, slug?: string): string {
  switch (kind) {
    case "site":
      return "/share/site.png";
    case "product":
      return `/share/specs/${slug ?? ""}.png`;
    case "brand":
      return `/share/brands/${slug ?? ""}.png`;
    case "ranking":
      return `/share/rankings/${slug ?? ""}.png`;
  }
}
