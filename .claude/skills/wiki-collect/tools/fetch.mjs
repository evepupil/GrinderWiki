// 取单页工具：给一个网址，存下原文和纯文字，打印这页里对收参数有用的东西。
// 只取给定的这一页（Shopify 商店的产品页顺带取它自己的产品数据），不跟链接、不翻页、不循环。
//
// 用法：
//   node fetch.mjs <网页网址> --out <这一路的文件夹> [--find weight,burr,hopper] [--cookie agreement=true]
//   node fetch.mjs <图片网址> --out <这一路的文件夹> --image [--name 1]
//
// 网页：原文存到 <文件夹>/evidence/，同名 .txt 是抽出的纯文字（PDF 也会抽文字）；
// --find 按关键词（逗号分隔，不分大小写）打印命中的行，方便直接找参数。
// 图片：存到 <文件夹>/images/，检查能不能打开、尺寸多大。
// --cookie 给这次的每个请求带上 cookie（可以写多次），用来打开只认 cookie 的年龄确认页后面的页面。
import { mkdirSync, writeFileSync } from "node:fs";
import { extname, join } from "node:path";
import sharp from "sharp";

const USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";
const TIMEOUT_MS = 30_000;
const RETRY_DELAYS_MS = [2_000, 5_000];

function parseArgs(argv) {
  const options = { url: undefined, out: undefined, image: false, name: undefined, find: [], cookies: [] };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--image") options.image = true;
    else if (arg === "--out") options.out = argv[(index += 1)];
    else if (arg === "--name") options.name = argv[(index += 1)];
    else if (arg === "--cookie") {
      const cookie = (argv[(index += 1)] ?? "").trim();
      if (!/^[^=;\s]+=[^;]*(;\s*[^=;\s]+=[^;]*)*$/.test(cookie)) {
        throw new Error("--cookie 写成 名字=值，例如 --cookie agreement=true");
      }
      options.cookies.push(cookie);
    } else if (arg === "--find")
      options.find = (argv[(index += 1)] ?? "")
        .split(",")
        .map((word) => word.trim().toLowerCase())
        .filter(Boolean);
    else if (options.url === undefined) options.url = arg;
    else throw new Error(`不认识的参数：${arg}`);
  }
  if (options.url === undefined || options.out === undefined) {
    throw new Error(
      "用法：node fetch.mjs <网址> --out <文件夹> [--image] [--name 名字] [--find 关键词,关键词] [--cookie 名字=值]",
    );
  }
  return options;
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** 这次运行每个请求都带的 cookie（--cookie）；没写就不带。 */
let requestCookie = null;

/** 取一个网址；网络错误、429、5xx 最多重试两次。返回最终网址、状态和内容。 */
async function download(url, accept) {
  for (let attempt = 0; ; attempt += 1) {
    try {
      const response = await fetch(url, {
        headers: {
          "user-agent": USER_AGENT,
          accept,
          "accept-language": "en-US,en;q=0.9",
          ...(requestCookie === null ? {} : { cookie: requestCookie }),
        },
        redirect: "follow",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      const retryable = response.status === 429 || response.status >= 500;
      if (retryable && attempt < RETRY_DELAYS_MS.length) {
        await sleep(RETRY_DELAYS_MS[attempt]);
        continue;
      }
      const body = Buffer.from(await response.arrayBuffer());
      return {
        finalUrl: response.url,
        status: response.status,
        type: response.headers.get("content-type") ?? "",
        body,
      };
    } catch (error) {
      if (attempt < RETRY_DELAYS_MS.length) {
        await sleep(RETRY_DELAYS_MS[attempt]);
        continue;
      }
      throw new Error(`取不到 ${url}：${error.cause?.code ?? error.message}`);
    }
  }
}

function timestamp() {
  return new Date().toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);
}

/** 存档文件名：时间-站点-路径，扩展名之前最长 72 个字符。 */
function evidenceName(url, extension) {
  const { hostname, pathname } = new URL(url);
  const path =
    pathname
      .replace(/[^a-z0-9]+/gi, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 50) || "index";
  const base = `${timestamp()}-${hostname.replace(/^www\./, "")}-${path}`.slice(0, 72);
  return `${base}.${extension}`;
}

function extensionFor(type, url) {
  if (type.includes("pdf")) return "pdf";
  if (type.includes("json")) return "json";
  if (type.includes("html")) return "html";
  if (type.includes("xml")) return "xml";
  const fromUrl = extname(new URL(url).pathname).slice(1).toLowerCase();
  return fromUrl || "txt";
}

const ENTITIES = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ndash: "–",
  mdash: "—",
  times: "×",
  deg: "°",
  reg: "®",
  trade: "™",
  hellip: "…",
};

function decodeEntities(text) {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, code) => {
    if (code[0] === "#") {
      const value = code[1].toLowerCase() === "x" ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      return Number.isFinite(value) ? String.fromCodePoint(value) : match;
    }
    return ENTITIES[code.toLowerCase()] ?? match;
  });
}

/** 网页转纯文字：去掉脚本和样式，块级标签换行，表格单元格用 | 隔开。 */
function htmlToText(html) {
  return decodeEntities(
    html
      .replace(/<(script|style|noscript|svg|template)\b[\s\S]*?<\/\1>/gi, " ")
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/<\/(td|th)>/gi, " | ")
      .replace(/<(br|\/p|\/div|\/li|\/tr|\/h[1-6]|\/section|\/article|\/dt|\/dd|\/table)\b[^>]*>/gi, "\n")
      .replace(/<[^>]+>/g, " "),
  )
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter((line) => line !== "" && line !== "|")
    .join("\n");
}

async function pdfToText(bytes) {
  const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const document = await getDocument({
    data: new Uint8Array(bytes),
    useSystemFonts: true,
    disableFontFace: true,
    verbosity: 0,
  }).promise;
  const pages = [];
  for (let number = 1; number <= document.numPages; number += 1) {
    const content = await (await document.getPage(number)).getTextContent();
    const text = content.items.map((item) => `${item.str}${item.hasEOL ? "\n" : " "}`).join("");
    pages.push(`--- 第 ${number} 页 ---\n${text.replace(/[ \t]+/g, " ").trim()}`);
  }
  return pages.join("\n\n");
}

function absolute(url, base) {
  try {
    return new URL(url.startsWith("//") ? `https:${url}` : url, base).href;
  } catch {
    return null;
  }
}

/** 页面里的结构化产品数据（JSON-LD 里的 Product）。 */
function productsFromJsonLd(html) {
  const found = [];
  const visit = (node) => {
    if (Array.isArray(node)) return node.forEach(visit);
    if (node === null || typeof node !== "object") return;
    const type = [node["@type"]].flat().join(",");
    if (/Product/.test(type)) found.push(node);
    for (const value of Object.values(node)) if (typeof value === "object") visit(value);
  };
  for (const match of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      visit(JSON.parse(match[1]));
    } catch {
      // 有的站 JSON-LD 写得不规范，跳过这一块
    }
  }
  return found.map((product) => ({
    name: product.name,
    sku: product.sku ?? product.mpn,
    brand: typeof product.brand === "object" ? product.brand?.name : product.brand,
    availability: [product.offers]
      .flat()
      .map((offer) => offer?.availability)
      .filter(Boolean)[0],
    images: [product.image]
      .flat()
      .filter(Boolean)
      .map((image) => (typeof image === "object" ? image.url : image)),
    weight: product.weight,
    description: typeof product.description === "string" ? product.description.slice(0, 300) : undefined,
  }));
}

function pageExtras(html, base) {
  const title = decodeEntities(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? "")
    .replace(/\s+/g, " ")
    .trim();
  const ogImage = /<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)/i.exec(html)?.[1];
  const images = new Set(ogImage ? [absolute(decodeEntities(ogImage), base)] : []);
  for (const match of html.matchAll(/<img\b[^>]*?(?:data-src|src)=["']([^"']+)["']/gi)) {
    const url = absolute(decodeEntities(match[1]), base);
    if (url && /\.(jpe?g|png|webp|avif)(\?|$)/i.test(url) && !/logo|icon|sprite|badge|flag|payment/i.test(url))
      images.add(url);
  }
  const pdfs = new Set();
  for (const match of html.matchAll(/href=["']([^"']+\.pdf(?:\?[^"']*)?)["']/gi))
    pdfs.add(absolute(decodeEntities(match[1]), base));
  return {
    title,
    images: [...images].filter(Boolean).slice(0, 20),
    pdfs: [...pdfs].filter(Boolean).slice(0, 10),
    ...brandMarks(html, base),
  };
}

/** 品牌标志线索：站点图标（link rel=icon、apple-touch-icon）和名字里带 logo 的图片。 */
function brandMarks(html, base) {
  const icons = [];
  for (const match of html.matchAll(/<link\b[^>]*>/gi)) {
    const tag = match[0];
    const rel = /rel=["']([^"']+)["']/i.exec(tag)?.[1] ?? "";
    if (!/icon/i.test(rel)) continue;
    const href = /href=["']([^"']+)["']/i.exec(tag)?.[1];
    if (!href) continue;
    const sizes = /sizes=["']([^"']+)["']/i.exec(tag)?.[1] ?? "";
    icons.push(`${rel}${sizes ? ` ${sizes}` : ""}：${absolute(decodeEntities(href), base)}`);
  }
  const logos = new Set();
  for (const match of html.matchAll(/<img\b[^>]*>/gi)) {
    const tag = match[0];
    if (!/logo/i.test(tag)) continue;
    const src = /(?:data-src|src)=["']([^"']+)["']/i.exec(tag)?.[1];
    if (src && !src.startsWith("data:")) logos.add(absolute(decodeEntities(src), base));
  }
  return { icons: icons.slice(0, 10), logos: [...logos].filter(Boolean).slice(0, 10) };
}

/** 页面里直接写在网页中的矢量 logo（带 logo 字样的 svg 标签），存成文件，最多 3 个。 */
function saveInlineLogos(html, finalUrl, evidenceDirectory) {
  const saved = [];
  for (const match of html.matchAll(/<svg\b[^>]*>[\s\S]*?<\/svg>/gi)) {
    const opening = /<svg\b[^>]*>/i.exec(match[0])?.[0] ?? "";
    if (!/logo/i.test(opening)) continue;
    let svg = match[0];
    if (!/xmlns=/i.test(opening)) svg = svg.replace(/<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"');
    const path = join(
      evidenceDirectory,
      evidenceName(finalUrl, "svg").replace(/\.svg$/, `-inline-logo-${saved.length + 1}.svg`),
    );
    writeFileSync(path, svg);
    saved.push(path);
    if (saved.length === 3) break;
  }
  return saved;
}

/** Shopify 商店的产品页：取同一产品的 .js 数据（标题、各版本、全部图片）。 */
async function shopifyProduct(html, finalUrl, evidenceDirectory) {
  const handle = /\/products\/([^/?#]+)/.exec(new URL(finalUrl).pathname)?.[1];
  if (!handle || !/cdn\.shopify\.com|Shopify\.shop|shopify-section/i.test(html)) return null;
  const url = `${new URL(finalUrl).origin}/products/${handle}.js`;
  const result = await download(url, "application/json");
  if (result.status !== 200) return null;
  const file = join(evidenceDirectory, evidenceName(url, "json"));
  writeFileSync(file, result.body);
  const data = JSON.parse(result.body.toString("utf8"));
  return {
    url,
    file,
    title: data.title,
    vendor: data.vendor,
    variants: (data.variants ?? []).map((variant) => ({
      title: variant.title,
      sku: variant.sku,
      available: variant.available,
    })),
    images: (data.images ?? []).map((image) => absolute(image, url)).slice(0, 12),
    descriptionText: htmlToText(data.description ?? ""),
  };
}

/** Shopify 商店的分类页：取这个分类的产品清单（每款的名字、品牌、网址、在不在售），按品牌数好。 */
async function shopifyCollection(html, finalUrl, evidenceDirectory) {
  const handle = /\/collections\/([^/?#]+)\/?$/.exec(new URL(finalUrl).pathname)?.[1];
  if (!handle || !/cdn\.shopify\.com|Shopify\.shop|shopify-section/i.test(html)) return null;
  const origin = new URL(finalUrl).origin;
  // 一次最多 250 款；原网址带 ?page=2 时取第 2 页，超过 250 款的分类由调用的人再取下一页。
  const page = new URL(finalUrl).searchParams.get("page") ?? "1";
  const url = `${origin}/collections/${handle}/products.json?limit=250&page=${page}`;
  const result = await download(url, "application/json");
  if (result.status !== 200) return null;
  const file = join(evidenceDirectory, evidenceName(url, "json"));
  writeFileSync(file, result.body);
  const products = (JSON.parse(result.body.toString("utf8")).products ?? []).map((product) => ({
    title: product.title,
    vendor: product.vendor,
    url: `${origin}/products/${product.handle}`,
    available: (product.variants ?? []).some((variant) => variant.available),
  }));
  const vendors = {};
  for (const product of products) vendors[product.vendor] = (vendors[product.vendor] ?? 0) + 1;
  return { url, file, products, vendors };
}

function findLines(text, words) {
  if (words.length === 0) return [];
  const lines = text.split("\n");
  return lines
    .flatMap((line, index) =>
      words.some((word) => line.toLowerCase().includes(word)) ? [`${index + 1}: ${line.slice(0, 300)}`] : [],
    )
    .slice(0, 60);
}

async function fetchPage(options) {
  const evidenceDirectory = join(options.out, "evidence");
  mkdirSync(evidenceDirectory, { recursive: true });
  const result = await download(
    options.url,
    "text/html,application/xhtml+xml,application/json,application/pdf;q=0.9,*/*;q=0.8",
  );
  const extension = extensionFor(result.type, result.finalUrl);
  const rawFile = join(evidenceDirectory, evidenceName(result.finalUrl, extension));
  writeFileSync(rawFile, result.body);

  let text;
  let extras = { title: "", images: [], pdfs: [] };
  let products = [];
  let shopify = null;
  let collection = null;
  if (extension === "pdf") {
    text = await pdfToText(result.body);
    // PDF 没有网页标题，用文件名当来源标题，例如 Encore-Product Sheet-v2.2_2023-EN.pdf
    const fileName = new URL(result.finalUrl).pathname.split("/").pop() ?? "";
    extras = { ...extras, title: decodeURIComponent(fileName.replace(/\+/g, " ")) };
  } else if (extension === "json") text = JSON.stringify(JSON.parse(result.body.toString("utf8")), null, 2);
  else {
    const html = result.body.toString("utf8");
    text = htmlToText(html);
    extras = pageExtras(html, result.finalUrl);
    extras.inlineLogos = saveInlineLogos(html, result.finalUrl, evidenceDirectory);
    products = productsFromJsonLd(html);
    shopify = await shopifyProduct(html, result.finalUrl, evidenceDirectory).catch(() => null);
    if (result.status === 200)
      collection = await shopifyCollection(html, result.finalUrl, evidenceDirectory).catch(() => null);
  }
  const textFile = `${rawFile.slice(0, -(extension.length + 1))}${extension === "txt" ? ".text" : ""}.txt`;
  writeFileSync(textFile, `${result.finalUrl}\n\n${text}\n`);

  const report = [
    `状态 ${result.status}  ${result.finalUrl}`,
    `标题：${extras.title || "（无）"}`,
    `原文：${rawFile}`,
    `纯文字：${textFile}（${text.length} 字）`,
  ];
  if (result.status >= 400) report.push("⚠ 这一页没取成功，别用它当来源；换官方的其他页面，或记进回报里的 BLOCKED。");
  if (products.length > 0) report.push("", "页面里的结构化产品数据：", JSON.stringify(products, null, 2));
  if (shopify) {
    report.push("", `Shopify 产品数据：${shopify.url}（存档 ${shopify.file}）`);
    report.push(
      JSON.stringify(
        { title: shopify.title, vendor: shopify.vendor, variants: shopify.variants, images: shopify.images },
        null,
        2,
      ),
    );
    report.push("注意：Shopify 各版本的 grams 是运输重量，不是产品重量，不要当重量用。");
    if (shopify.descriptionText) report.push("", "产品描述：", shopify.descriptionText.slice(0, 4000));
  }
  if (collection && collection.products.length > 0) {
    report.push(
      "",
      `Shopify 分类清单：${collection.url}（存档 ${collection.file}），共 ${collection.products.length} 款`,
    );
    report.push(
      `按品牌：${Object.entries(collection.vendors)
        .sort((a, b) => b[1] - a[1])
        .map(([vendor, count]) => `${vendor} ${count}`)
        .join("，")}`,
    );
    report.push(
      ...collection.products.map(
        (product) => `- ${product.vendor} | ${product.title} | ${product.available ? "有货" : "无货"} | ${product.url}`,
      ),
    );
  }
  if (extras.icons?.length > 0)
    report.push("", "站点图标（做方形小图标用，优先 apple-touch-icon 或 192 以上的 PNG）：", ...extras.icons);
  if (extras.logos?.length > 0) report.push("", "带 logo 字样的图片：", ...extras.logos);
  if (extras.inlineLogos?.length > 0) report.push("", "页面里内嵌的矢量 logo，已存成文件：", ...extras.inlineLogos);
  if (extras.images.length > 0) report.push("", "图片地址：", ...extras.images);
  if (extras.pdfs.length > 0) report.push("", "页面上的 PDF（说明书、规格表常在这里）：", ...extras.pdfs);
  const hits = findLines(text, options.find);
  if (options.find.length > 0)
    report.push("", `关键词命中（${options.find.join("、")}）：`, ...(hits.length > 0 ? hits : ["（没有命中）"]));
  report.push(
    "",
    "来源写法（excerpt 换成页面原话，kind 按网站选 official / retailer / press；收集说明名单里的测评站选 review）：",
    JSON.stringify({
      url: result.finalUrl,
      title: extras.title || shopify?.title || "",
      retrievedAt: new Date().toISOString().slice(0, 10),
      excerpt: "…",
      kind: "official",
    }),
  );
  return report.join("\n");
}

async function fetchImage(options) {
  const directory = join(options.out, "images");
  mkdirSync(directory, { recursive: true });
  const result = await download(options.url, "image/avif,image/webp,image/png,image/jpeg,*/*;q=0.5");
  if (result.status !== 200) throw new Error(`图片取不到：状态 ${result.status}`);
  const metadata = await sharp(result.body)
    .metadata()
    .catch(() => null);
  if (metadata === null || !["jpeg", "png", "webp", "avif", "heif", "svg"].includes(metadata.format)) {
    const ico = /icon|ico/i.test(result.type) || /\.ico(\?|$)/i.test(result.finalUrl);
    throw new Error(
      ico
        ? "ICO 格式的图标打不开，换 apple-touch-icon 或 PNG 格式的图标"
        : `这个网址不是能打开的图片（${result.type || "未知类型"}）`,
    );
  }
  const extension = { jpeg: "jpg", png: "png", webp: "webp", avif: "avif", heif: "avif", svg: "svg" }[metadata.format];
  const base =
    options.name ??
    new URL(result.finalUrl).pathname
      .split("/")
      .pop()
      .replace(/\.[a-z0-9]+$/i, "")
      .slice(0, 40);
  const file = join(directory, `${base}.${extension}`);
  writeFileSync(file, result.body);
  const lines = [
    `已存 ${file}`,
    `尺寸 ${metadata.width}×${metadata.height}，${Math.round(result.body.length / 1024)} KB`,
    `图片网址：${result.finalUrl}`,
  ];
  if (Math.max(metadata.width, metadata.height) < 800) {
    lines.push(
      "⚠ 图片偏小（长边不到 800 像素）；Shopify 图片去掉网址里的 _100x 这类尺寸后缀或 width 参数，通常能拿到大图。",
    );
  }
  return lines.join("\n");
}

try {
  const options = parseArgs(process.argv.slice(2));
  requestCookie = options.cookies.length > 0 ? options.cookies.join("; ") : null;
  process.stdout.write(`${options.image ? await fetchImage(options) : await fetchPage(options)}\n`);
} catch (error) {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
}
