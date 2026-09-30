/* eslint-disable @next/next/no-img-element -- 这里的图是交给出图工具（Satori）排版的，不是网页里的图片 */
import type { CSSProperties, ReactElement } from "react";
import { SHARE_IMAGE_SIZE } from "./share-images";

// 分享卡片的版式（1200×630，功能 16.5）：照网站的版式做——浅灰底、白色圆角图块、克制的字重，
// 只在站标上用站点主色。出图工具只认行内样式，不认 CSS 变量，所以令牌值在 CARD_TOKENS 里集中写一份，
// 和 docs/前端设计.md 的浅色主题一致；改令牌时两处一起改。

export const CARD_TOKENS = {
  page: "#F5F5F5",
  tile: "#FFFFFF",
  text: "#222222",
  muted: "#6A6A6A",
  font: "Figtree",
  padding: 56,
  radius: 28,
} as const;

/** 一张产品图：已经转成出图工具能读的 PNG 数据地址；opaque 的照片铺满图块，透明底的四周留 8%。 */
export interface CardPhoto {
  readonly src: string;
  readonly opaque: boolean;
  readonly background: string | null;
}

export interface CardSite {
  readonly name: string;
  /** 站标的 SVG 数据地址，颜色已经换成站点主色。 */
  readonly mark: string;
  /** 正式域名去掉 https://，例如 grinderwiki.com。 */
  readonly host: string;
}

const column: CSSProperties = { display: "flex", flexDirection: "column" };
const row: CSSProperties = { display: "flex", flexDirection: "row", alignItems: "center" };

function Frame({ children }: { children: ReactElement | ReactElement[] }) {
  return (
    <div
      style={{
        ...column,
        width: SHARE_IMAGE_SIZE.width,
        height: SHARE_IMAGE_SIZE.height,
        padding: CARD_TOKENS.padding,
        background: CARD_TOKENS.page,
        color: CARD_TOKENS.text,
        fontFamily: CARD_TOKENS.font,
      }}
    >
      {children}
    </div>
  );
}

function SiteLine({ site, withHost }: { site: CardSite; withHost: boolean }) {
  return (
    <div style={{ ...row, justifyContent: "space-between", width: "100%" }}>
      <div style={{ ...row, gap: 14 }}>
        <img src={site.mark} width={40} height={40} alt="" />
        <span style={{ fontSize: 30, fontWeight: 700 }}>{site.name}</span>
      </div>
      {withHost ? <span style={{ fontSize: 26, color: CARD_TOKENS.muted }}>{site.host}</span> : <span />}
    </div>
  );
}

function PhotoTile({ photo, width, height }: { photo: CardPhoto | null; width: number; height: number }) {
  const inset = photo?.opaque ? 0 : Math.round(Math.min(width, height) * 0.08);
  return (
    <div
      style={{
        ...row,
        justifyContent: "center",
        width,
        height,
        borderRadius: CARD_TOKENS.radius,
        overflow: "hidden",
        background: photo?.opaque ? (photo.background ?? CARD_TOKENS.tile) : CARD_TOKENS.tile,
      }}
    >
      {photo ? (
        <img
          src={photo.src}
          width={width - inset * 2}
          height={height - inset * 2}
          alt=""
          style={{ objectFit: photo.opaque ? "cover" : "contain" }}
        />
      ) : (
        <span />
      )}
    </div>
  );
}

/** 按名字长短挑字号，长型号最多排两行。 */
function titleSize(text: string, sizes: readonly [number, number, number]): number {
  if (text.length <= 18) return sizes[0];
  if (text.length <= 32) return sizes[1];
  return sizes[2];
}

export interface ProductCardData {
  readonly site: CardSite;
  readonly brand: string;
  readonly model: string;
  /** 例如 Manual grinder with conical burrs。 */
  readonly subtitle: string;
  /** 例如 50 mm burrs · Stepped · 6.6 lb (3 kg)。 */
  readonly summary: string;
  readonly photo: CardPhoto | null;
}

/** 产品：左边大图块，右边站名、品牌、型号、一句类型和关键参数。 */
export function ProductCard({ site, brand, model, subtitle, summary, photo }: ProductCardData) {
  const tile = SHARE_IMAGE_SIZE.height - CARD_TOKENS.padding * 2;
  return (
    <Frame>
      <div style={{ ...row, alignItems: "stretch", height: "100%" }}>
        <PhotoTile photo={photo} width={tile} height={tile} />
        <div style={{ ...column, justifyContent: "space-between", flex: 1, marginLeft: 56 }}>
          <SiteLine site={site} withHost={false} />
          <div style={{ ...column }}>
            <span style={{ fontSize: 34, color: CARD_TOKENS.muted }}>{brand}</span>
            <span style={{ fontSize: titleSize(model, [64, 52, 42]), fontWeight: 600, lineHeight: 1.1, marginTop: 6 }}>
              {model}
            </span>
            <span style={{ fontSize: 30, marginTop: 28 }}>{subtitle}</span>
            <span style={{ fontSize: 28, color: CARD_TOKENS.muted, marginTop: 10, lineHeight: 1.3 }}>{summary}</span>
          </div>
          <span style={{ fontSize: 26, color: CARD_TOKENS.muted }}>{site.host}</span>
        </div>
      </div>
    </Frame>
  );
}

export interface ShelfCardData {
  readonly site: CardSite;
  readonly title: string;
  /** 标题下面一行灰字，例如「12 grinders · Taiwan」。 */
  readonly line: string;
  /** 下面一排图块，最多 3 张；排行时带名次。 */
  readonly photos: readonly { readonly photo: CardPhoto | null; readonly rank?: number }[];
}

/** 品牌、单项排行：标题、一行灰字，下面三张产品图块（排行的图块左上角写名次）。 */
export function ShelfCard({ site, title, line, photos }: ShelfCardData) {
  const gap = 16;
  const width = Math.floor((SHARE_IMAGE_SIZE.width - CARD_TOKENS.padding * 2 - gap * 2) / 3);
  return (
    <Frame>
      <SiteLine site={site} withHost />
      <span style={{ fontSize: titleSize(title, [64, 52, 44]), fontWeight: 600, lineHeight: 1.1, marginTop: 34 }}>
        {title}
      </span>
      <span style={{ fontSize: 30, color: CARD_TOKENS.muted, marginTop: 10 }}>{line}</span>
      <div style={{ ...row, gap, marginTop: "auto" }}>
        {photos.slice(0, 3).map((item, index) => (
          <div key={index} style={{ display: "flex", position: "relative" }}>
            <PhotoTile photo={item.photo} width={width} height={250} />
            {item.rank === undefined ? null : (
              <span
                style={{
                  position: "absolute",
                  top: 16,
                  left: 16,
                  padding: "4px 16px",
                  borderRadius: 999,
                  background: CARD_TOKENS.text,
                  color: CARD_TOKENS.tile,
                  fontSize: 26,
                  fontWeight: 700,
                }}
              >
                {`#${String(item.rank)}`}
              </span>
            )}
          </div>
        ))}
      </div>
    </Frame>
  );
}

export interface SiteCardData {
  readonly site: CardSite;
  /** 首页的一句摘要。 */
  readonly tagline: string;
  readonly photos: readonly (CardPhoto | null)[];
}

/** 整站：大号站名和一句话，下面一排五张产品图块。其他没有专属图的页面都用它。 */
export function SiteCard({ site, tagline, photos }: SiteCardData) {
  const gap = 16;
  const width = Math.floor((SHARE_IMAGE_SIZE.width - CARD_TOKENS.padding * 2 - gap * 4) / 5);
  return (
    <Frame>
      <div style={{ ...row, gap: 20 }}>
        <img src={site.mark} width={72} height={72} alt="" />
        <span style={{ fontSize: 72, fontWeight: 700 }}>{site.name}</span>
      </div>
      <span style={{ fontSize: 34, color: CARD_TOKENS.muted, marginTop: 24, lineHeight: 1.3 }}>{tagline}</span>
      <div style={{ ...row, gap, marginTop: "auto" }}>
        {photos.slice(0, 5).map((photo, index) => (
          <PhotoTile key={index} photo={photo} width={width} height={width} />
        ))}
      </div>
      <span style={{ fontSize: 26, color: CARD_TOKENS.muted, marginTop: 24 }}>{site.host}</span>
    </Frame>
  );
}
