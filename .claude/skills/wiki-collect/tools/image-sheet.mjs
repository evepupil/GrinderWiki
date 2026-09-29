// 把网站数据里每款产品的主图拼成几张总览图，给主会话逐张看：场景照、局部特写、别的型号的图。
// 复核苦工看不到图片内容，这一步只能主会话自己看。先 pnpm wiki export，再跑这个。
//
// 用法：node image-sheet.mjs --site grinders [--out <目录>]
// 总览图写到 <目录>/products-<序号>.png（默认 .fleet/image-sheets/），每张 48 款，图下写序号和型号标识。
import { mkdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..");
const sharp = createRequire(join(PROJECT_ROOT, "packages", "build", "package.json"))("sharp");

const CELL = 160;
const LABEL = 30;
const COLUMNS = 8;
const PER_SHEET = 48;

function option(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? fallback : process.argv[index + 1];
}

const escapeXml = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;");

async function main() {
  const site = option("site");
  if (!site) throw new Error("缺少 --site");
  const out = resolve(option("out", join(PROJECT_ROOT, ".fleet", "image-sheets")));
  mkdirSync(out, { recursive: true });
  const data = JSON.parse(readFileSync(join(PROJECT_ROOT, "apps", "site", "src", "data", `${site}.json`), "utf8"));
  const products = data.products;
  for (let start = 0; start < products.length; start += PER_SHEET) {
    const chunk = products.slice(start, start + PER_SHEET);
    const parts = [];
    for (const [offset, product] of chunk.entries()) {
      const left = (offset % COLUMNS) * CELL;
      const top = Math.floor(offset / COLUMNS) * (CELL + LABEL);
      if (product.image) {
        const file = join(PROJECT_ROOT, "apps", "site", "public", product.image.src);
        const input = await sharp(file)
          .resize(CELL - 8, CELL - 8, { fit: "contain", background: "#ffffff" })
          .flatten({ background: "#ffffff" })
          .png()
          .toBuffer();
        parts.push({ input, left: left + 4, top: top + 4 });
      }
      const label = escapeXml(`${String(start + offset + 1)}. ${product.slug}`.slice(0, 26));
      parts.push({
        input: Buffer.from(
          `<svg width="${CELL}" height="${LABEL}"><text x="3" y="18" font-size="11" font-family="Arial">${label}</text></svg>`,
        ),
        left,
        top: top + CELL,
      });
    }
    const rows = Math.ceil(chunk.length / COLUMNS);
    const file = join(out, `products-${String(start / PER_SHEET)}.png`);
    await sharp({
      create: { width: COLUMNS * CELL, height: rows * (CELL + LABEL), channels: 3, background: "#eeeeee" },
    })
      .composite(parts)
      .png()
      .toFile(file);
    process.stdout.write(`${file}\n`);
  }
}

main().catch((error) => {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
});
