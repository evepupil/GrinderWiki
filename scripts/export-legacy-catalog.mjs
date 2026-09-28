// 把旧版本机主库里的磨豆机导出成前端样板用的数据文件和网页图片。
// 旧库只读打开；输出目录都在 .gitignore 里，随时可以重新生成。
import { DatabaseSync } from "node:sqlite";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import sharp from "sharp";

const DB_PATH = "sites/grinders/catalog.sqlite";
const DATA_OUT = "apps/site/src/data/grinders.json";
const IMAGE_DIR = "apps/site/public/products";
// 旧版上架规矩：有值的参数不到 5 条的产品不展示。
const MINIMUM_FACTS = 5;
const IMAGE_SIZE = 800;

const db = new DatabaseSync(DB_PATH, { readOnly: true });

const products = db
  .prepare(
    `select p.slug, b.name as brand, p.model, p.availability, p.official_url as officialUrl, p.aliases_json as aliasesJson
     from products p join brands b on b.id = p.brand_id
     order by b.name, p.model`,
  )
  .all();

const parameterRows = db
  .prepare(`select product_slug as slug, key, value_type as type, value_json as valueJson, unit from parameters`)
  .all();

const imageRows = db.prepare(`select product_slug as slug, bytes, alt from product_images where ordinal = 0`).all();

/** 把一行参数整理成前端直接能用的形状。 */
function toSpec(row) {
  const value = JSON.parse(row.valueJson);
  const unit = row.unit ?? undefined;
  if (row.type === "number") {
    if (value && typeof value === "object" && "min" in value && "max" in value) {
      return { kind: "range", min: value.min, max: value.max, unit };
    }
    return { kind: "number", value, unit };
  }
  if (row.type === "boolean") return { kind: "boolean", value: Boolean(value) };
  if (row.type === "multiselect") return { kind: "multiselect", value: Array.isArray(value) ? value : [] };
  return { kind: row.type === "enum" ? "enum" : "text", value: String(value) };
}

const specsBySlug = new Map();
for (const row of parameterRows) {
  const specs = specsBySlug.get(row.slug) ?? {};
  specs[row.key] = toSpec(row);
  specsBySlug.set(row.slug, specs);
}

mkdirSync(IMAGE_DIR, { recursive: true });
const imagesBySlug = new Map();
for (const row of imageRows) {
  const file = `${row.slug}.webp`;
  // 不透明的图（白底、灰底照片）在卡片里铺满图块；透明底的图四周留白。
  const { isOpaque } = await sharp(Buffer.from(row.bytes)).stats();
  const info = await sharp(Buffer.from(row.bytes))
    .resize(IMAGE_SIZE, IMAGE_SIZE, { fit: "inside", withoutEnlargement: true })
    .webp({ quality: 82 })
    .toFile(join(IMAGE_DIR, file));
  imagesBySlug.set(row.slug, {
    src: `/products/${file}`,
    width: info.width,
    height: info.height,
    alt: row.alt,
    opaque: isOpaque,
  });
}

const output = products
  .map((p) => ({
    slug: p.slug,
    brand: p.brand,
    model: p.model,
    aliases: JSON.parse(p.aliasesJson),
    availability: p.availability,
    officialUrl: p.officialUrl,
    image: imagesBySlug.get(p.slug) ?? null,
    specs: specsBySlug.get(p.slug) ?? {},
  }))
  .filter((p) => Object.keys(p.specs).length >= MINIMUM_FACTS);

mkdirSync(dirname(DATA_OUT), { recursive: true });
writeFileSync(DATA_OUT, JSON.stringify({ products: output }, null, 2) + "\n");
console.log(`exported ${output.length} of ${products.length} products, ${imagesBySlug.size} images`);
