// 把网站数据里每款产品的主图拼成几张总览图，给主会话逐张看：场景照、局部特写、别的型号的图。
// 复核苦工看不到图片内容，这一步只能主会话自己看。先 pnpm wiki export，再跑这个。
//
// 用法：node image-sheet.mjs --site <站点> [--out <目录>] [--all]
// 总览图写到 <目录>/products-<序号>.png（默认 .fleet/image-sheets/），每张 48 款，图下写序号和型号标识。
// --all：每款一行，把这款的全部产品图排开（最多 6 张），挑主图、找错图用。
import { mkdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..");
const sharp = createRequire(join(PROJECT_ROOT, "packages", "build", "package.json"))("sharp");
const DATA_DIRECTORY = join(PROJECT_ROOT, "apps", "site", "src", "data");

const CELL = 160;
const LABEL = 30;
const COLUMNS = 8;
const PER_SHEET = 48;
/** --all 时每行最多排几张：一款最多 6 张产品图。 */
const GALLERY_COLUMNS = 6;
const GALLERY_ROWS_PER_SHEET = 12;

function option(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? fallback : process.argv[index + 1];
}

const escapeXml = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;");

/** 导出的网站数据（catalog.json），先确认是这个站导出的。 */
function loadProducts(site) {
  const bundle = JSON.parse(readFileSync(join(DATA_DIRECTORY, "site.json"), "utf8"));
  if (bundle.site?.id !== site) {
    throw new Error(`网站数据是「${String(bundle.site?.id)}」站导出的，先跑 pnpm wiki export --site ${site}`);
  }
  return JSON.parse(readFileSync(join(DATA_DIRECTORY, "catalog.json"), "utf8")).products;
}

async function tile(src) {
  return sharp(join(PROJECT_ROOT, "apps", "site", "public", src))
    .resize(CELL - 8, CELL - 8, { fit: "contain", background: "#ffffff" })
    .flatten({ background: "#ffffff" })
    .png()
    .toBuffer();
}

function label(text, left, top) {
  return {
    input: Buffer.from(
      `<svg width="${CELL}" height="${LABEL}"><text x="3" y="18" font-size="11" font-family="Arial">${escapeXml(text.slice(0, 26))}</text></svg>`,
    ),
    left,
    top,
  };
}

async function writeSheet(file, columns, rows, parts) {
  await sharp({ create: { width: columns * CELL, height: rows * (CELL + LABEL), channels: 3, background: "#eeeeee" } })
    .composite(parts)
    .png()
    .toFile(file);
  process.stdout.write(`${file}\n`);
}

/** 每张 48 款，每款一格主图。 */
async function mainImageSheets(products, out) {
  for (let start = 0; start < products.length; start += PER_SHEET) {
    const chunk = products.slice(start, start + PER_SHEET);
    const parts = [];
    for (const [offset, product] of chunk.entries()) {
      const left = (offset % COLUMNS) * CELL;
      const top = Math.floor(offset / COLUMNS) * (CELL + LABEL);
      if (product.image) parts.push({ input: await tile(product.image.src), left: left + 4, top: top + 4 });
      parts.push(label(`${String(start + offset + 1)}. ${product.slug}`, left, top + CELL));
    }
    const rows = Math.ceil(chunk.length / COLUMNS);
    await writeSheet(join(out, `products-${String(start / PER_SHEET)}.png`), COLUMNS, rows, parts);
  }
}

/** 每款一行，排开全部产品图；第一格下面写型号标识，其余写第几张。 */
async function gallerySheets(products, out) {
  for (let start = 0; start < products.length; start += GALLERY_ROWS_PER_SHEET) {
    const chunk = products.slice(start, start + GALLERY_ROWS_PER_SHEET);
    const parts = [];
    for (const [row, product] of chunk.entries()) {
      const top = row * (CELL + LABEL);
      const images = (product.gallery ?? (product.image ? [product.image] : [])).slice(0, GALLERY_COLUMNS);
      for (const [column, image] of images.entries()) {
        parts.push({ input: await tile(image.src), left: column * CELL + 4, top: top + 4 });
        const text = column === 0 ? `${String(start + row + 1)}. ${product.slug}` : `第 ${String(column + 1)} 张`;
        parts.push(label(text, column * CELL, top + CELL));
      }
      if (images.length === 0)
        parts.push(label(`${String(start + row + 1)}. ${product.slug}（没有图）`, 0, top + CELL));
    }
    await writeSheet(
      join(out, `gallery-${String(start / GALLERY_ROWS_PER_SHEET)}.png`),
      GALLERY_COLUMNS,
      chunk.length,
      parts,
    );
  }
}

async function main() {
  const site = option("site");
  if (!site) throw new Error("缺少 --site");
  const out = resolve(option("out", join(PROJECT_ROOT, ".fleet", "image-sheets")));
  mkdirSync(out, { recursive: true });
  const products = loadProducts(site);
  if (process.argv.includes("--all")) await gallerySheets(products, out);
  else await mainImageSheets(products, out);
}

main().catch((error) => {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
});
