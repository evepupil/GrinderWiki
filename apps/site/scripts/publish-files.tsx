// 构建完成后生成给搜索引擎、AI 和社交平台的文件：robots.txt、sitemap.xml、llms.txt 和 llms-full.txt、
// 每款产品的 JSON 和纯文字版、分享卡片的预览图。
// 网站的 build 在 next build 之后自动跑它；也可以单独跑（apps/site 目录）：tsx scripts/publish-files.tsx out
// 定了正式域名（site.json 的 origin）才写 robots.txt 以外的文件：它们都要带域名的完整网址。
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { ReactElement } from "react";
import { ImageResponse } from "next/og";
import sharp from "sharp";
import { countryName } from "../src/lib/catalog/countries";
import { loadBrands, loadProducts } from "../src/lib/catalog/data";
import { paramName } from "../src/lib/catalog/parameters";
import { buildRankings, rankingTitle } from "../src/lib/catalog/rankings";
import { productSubtitle, summaryLine } from "../src/lib/catalog/summary";
import type { Product } from "../src/lib/catalog/types";
import type { I18n } from "../src/lib/i18n/translator";
import { datasetFiles } from "../src/lib/publish/dataset";
import { llmsFullTxt, llmsTxt } from "../src/lib/publish/llms";
import { productJson, productJsonPath, productMarkdown, productMarkdownPath } from "../src/lib/publish/product-files";
import { robotsTxt } from "../src/lib/publish/robots";
import { ProductCard, ShelfCard, SiteCard, type CardPhoto, type CardSite } from "../src/lib/publish/share-cards";
import { SHARE_IMAGE_SIZE, shareImagePath } from "../src/lib/publish/share-images";
import { sitePages } from "../src/lib/publish/site-pages";
import { sitemapEntries, sitemapXml } from "../src/lib/publish/sitemap";
import { getI18n } from "../src/lib/site/load";

const outDirectory = path.resolve(process.argv[2] ?? "out");
const publicDirectory = path.resolve("public");

function write(relative: string, content: string | Buffer): void {
  const target = path.join(outDirectory, ...relative.replace(/^\//, "").split("/"));
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, content);
}

const FONT_WEIGHTS = [400, 600, 700] as const;

function cardFonts() {
  const files = path.resolve("node_modules", "@fontsource", "figtree", "files");
  return FONT_WEIGHTS.map((weight) => ({
    name: "Figtree",
    data: readFileSync(path.join(files, `figtree-latin-${String(weight)}-normal.woff`)),
    weight,
    style: "normal" as const,
  }));
}

function cardSite(i18n: I18n, origin: string): CardSite {
  const config = i18n.site.config;
  const mark = i18n.site.spec.icons.mark.replace(/currentColor/g, config.accentColor);
  return {
    name: config.name,
    mark: `data:image/svg+xml;base64,${Buffer.from(mark).toString("base64")}`,
    host: new URL(origin).host,
  };
}

/** 产品图转成出图工具能读的 PNG（它不认 WebP），缩到够用的大小，同一款只转一次。 */
function photoLoader() {
  const cache = new Map<string, Promise<CardPhoto | null>>();
  return (product: Product): Promise<CardPhoto | null> => {
    const image = product.image;
    if (image === null) return Promise.resolve(null);
    let loading = cache.get(product.slug);
    if (loading === undefined) {
      loading = sharp(path.join(publicDirectory, ...image.src.replace(/^\//, "").split("/")))
        .resize(640, 640, { fit: "inside", withoutEnlargement: true })
        .png()
        .toBuffer()
        .then((png) => ({
          src: `data:image/png;base64,${png.toString("base64")}`,
          opaque: image.opaque,
          background: image.background,
        }));
      cache.set(product.slug, loading);
    }
    return loading;
  };
}

async function writeShareImages(i18n: I18n, origin: string): Promise<number> {
  const fonts = cardFonts();
  const site = cardSite(i18n, origin);
  const photo = photoLoader();
  const products = loadProducts();
  const available = products.filter((product) => product.availability === "available");
  let count = 0;
  const render = async (file: string, card: ReactElement) => {
    const response = new ImageResponse(card, { ...SHARE_IMAGE_SIZE, fonts });
    write(file, Buffer.from(await response.arrayBuffer()));
    count += 1;
  };

  // 整站：五张图块，先每个品牌挑一款有图的在售产品，品牌不够五个时再用其他款补满。
  const pictured = available.filter((product) => product.image !== null);
  const oneEach = [...new Map(pictured.map((product) => [product.brand, product])).values()];
  const shelf = [...oneEach, ...pictured.filter((product) => !oneEach.includes(product))].slice(0, 5);
  await render(
    shareImagePath("site"),
    <SiteCard site={site} tagline={i18n.t("meta.home.description")} photos={await Promise.all(shelf.map(photo))} />,
  );

  for (const product of products) {
    await render(
      shareImagePath("product", product.slug),
      <ProductCard
        site={site}
        brand={product.brand}
        model={product.model}
        subtitle={productSubtitle(i18n, product)}
        summary={summaryLine(i18n, product)}
        photo={await photo(product)}
      />,
    );
  }

  for (const brand of loadBrands()) {
    const listed = brand.products.filter((product) => product.availability === "available");
    const shown = listed.length > 0 ? listed : brand.products;
    const line = [
      i18n.t("count", { count: listed.length }),
      ...(brand.country ? [countryName(i18n, brand.country)] : []),
    ];
    await render(
      shareImagePath("brand", brand.slug),
      <ShelfCard
        site={site}
        title={brand.name}
        line={line.join(" · ")}
        photos={await Promise.all(shown.slice(0, 3).map(async (product) => ({ photo: await photo(product) })))}
      />,
    );
  }

  for (const ranking of buildRankings(i18n.site, available)) {
    await render(
      shareImagePath("ranking", ranking.slug),
      <ShelfCard
        site={site}
        title={rankingTitle(i18n, ranking)}
        line={i18n.t("rankings.subtitle", {
          count: ranking.entries.length,
          name: i18n.lower(paramName(i18n, ranking.key)),
        })}
        photos={await Promise.all(
          ranking.entries.slice(0, 3).map(async (entry) => ({ photo: await photo(entry.product), rank: entry.rank })),
        )}
      />,
    );
  }
  return count;
}

async function main(): Promise<void> {
  const i18n = getI18n();
  const origin = i18n.site.config.origin;
  write("robots.txt", robotsTxt(i18n.site.config));
  if (origin === null) {
    console.log("publish-files: robots.txt（站点还没定正式域名，不写站点地图和预览图）");
    return;
  }
  const products = loadProducts();
  const brands = loadBrands();
  const entries = sitemapEntries(sitePages(i18n, products, brands), i18n.site.config, origin);
  write("sitemap.xml", sitemapXml(entries));
  write("llms.txt", llmsTxt(i18n, products, brands.length));
  write("llms-full.txt", llmsFullTxt(i18n, products, brands.length));
  const dataset = datasetFiles(i18n, products);
  for (const file of dataset) write(file.path, file.content);
  for (const product of products) {
    write(productJsonPath(product), `${JSON.stringify(productJson(i18n, product), null, 2)}\n`);
    write(productMarkdownPath(product), productMarkdown(i18n, product));
  }
  const images = await writeShareImages(i18n, origin);
  console.log(
    `publish-files: robots.txt、sitemap.xml（${String(entries.length)} 个网址）、llms.txt、llms-full.txt、` +
      `${String(dataset.length)} 个整库下载文件、` +
      `${String(products.length)} 款产品的 JSON 和纯文字版、${String(images)} 张分享预览图`,
  );
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
