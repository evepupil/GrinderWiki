// 批量填任务书：拿第 1、2 步交回的清单，按模板填好一批任务书，打印派活命令。给主会话用。
//
// 用法：
//   node brief.mjs models  --site <站点> --brands <brands.json> --pick 品牌名,品牌名
//   node brief.mjs product --site <站点> --models <models.json> --pick 型号标识,型号标识 [--focus 参数,参数]
//   node brief.mjs review  --site <站点> --files <product.json>,<product.json> --name 批次名
//
// 任务书写到 .fleet/briefs/<日期>-<种类>-<标识>.md。「主库里现有的资料」一律填「无」，
// 要补缺的款请派之前手动改那一行。重点参数不写时取品类定义里的必填参数和列表参数。
// 写好的任务书可以直接交给 round.mjs dispatch 派出去并记账。
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const SKILL_DIRECTORY = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const PROJECT_ROOT = resolve(SKILL_DIRECTORY, "..", "..", "..");

function parseArgs(argv) {
  const [kind, ...rest] = argv;
  const options = { kind };
  for (let index = 0; index < rest.length; index += 2) {
    const flag = rest[index];
    const value = rest[index + 1];
    if (!flag?.startsWith("--") || value === undefined) throw new Error(`参数要成对写：--名字 值（出错在 ${flag}）`);
    options[flag.slice(2)] = value;
  }
  if (!["models", "product", "review"].includes(kind)) throw new Error("第一个参数只能是 models、product 或 review");
  if (!options.site) throw new Error("缺少 --site");
  return options;
}

function template(name) {
  return readFileSync(join(SKILL_DIRECTORY, "templates", name), "utf8").replace(/^> 主会话填好[^\n]*\n\n/m, "");
}

function fill(text, values) {
  let result = text;
  for (const [key, value] of Object.entries(values)) result = result.split(`{${key}}`).join(value);
  const left = result.match(/\{[^}\s]{1,24}\}/g);
  if (left) throw new Error(`模板里还有没填的空：${left.join("、")}`);
  return result;
}

const list = (value) =>
  (value ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
const readJson = (file) => JSON.parse(readFileSync(resolve(file), "utf8"));
const today = () => new Date().toISOString().slice(0, 10);
const slugify = (text) =>
  text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/** 重点参数的默认值：品类定义里的必填参数和产品列表上显示的参数。 */
function defaultFocus(site) {
  const category = readJson(join(PROJECT_ROOT, "sites", site, "category.json"));
  return [...new Set([...category.requiredFields, ...category.listFields])].join("、");
}

/** 写一份任务书，返回派活要用的信息：文件、看板上的标题、角色、超时分钟。 */
function write(fileName, text, title, role) {
  const directory = join(PROJECT_ROOT, ".fleet", "briefs");
  mkdirSync(directory, { recursive: true });
  const path = join(directory, fileName);
  writeFileSync(path, text);
  return { path, title, role, timeout: fileName.includes("-product-") ? 60 : 40 };
}

export function modelsBriefs(options) {
  const brands = readJson(options.brands).brands;
  return list(options.pick).map((name) => {
    const brand = brands.find((entry) => entry.name.toLowerCase() === name.toLowerCase());
    if (!brand) throw new Error(`品牌清单里没有 ${name}`);
    const slug = slugify(brand.name);
    const text = fill(template("任务书-列型号.md"), {
      项目目录: PROJECT_ROOT,
      站点: options.site,
      品牌: brand.name,
      品牌标识: slug,
      官网: brand.website,
      目录页: brand.catalogUrl ?? "品牌清单里没找到，从官网首页的导航找这类产品的目录",
      "已有型号，没有写「无」": options.existing ?? "无",
    });
    return write(`${today()}-models-${slug}.md`, text, `列型号：${brand.name}`, "collector");
  });
}

export function productBriefs(options) {
  const models = readJson(options.models);
  const brandSlug = slugify(models.brand);
  const focus = options.focus ? list(options.focus).join("、") : defaultFocus(options.site);
  return list(options.pick).map((slug) => {
    const model = models.models.find((entry) => entry.slug === slug);
    if (!model) throw new Error(`型号清单里没有 ${slug}`);
    const text = fill(template("任务书-收一款.md"), {
      项目目录: PROJECT_ROOT,
      站点: options.site,
      品牌: models.brand,
      型号: model.model,
      品牌标识: brandSlug,
      型号标识: model.slug,
      官方产品页: model.officialUrl,
      "其他网址，没有写「无」": model.notes ? `无（型号清单的备注：${model.notes}）` : "无",
      重点参数: focus,
      "无；或「已有，这次补：…」": "无",
    });
    return write(`${today()}-product-${model.slug}.md`, text, `收数据：${models.brand} ${model.model}`, "collector");
  });
}

export function reviewBrief(options) {
  const files = list(options.files).map((file) => resolve(PROJECT_ROOT, file));
  if (files.length === 0) throw new Error("缺少 --files");
  const name = options.name ?? today();
  // 模板里「要查的资料」那一行本身带着嵌套的空，整行先换成文件清单再填别的空。
  const withFiles = template("任务书-复核.md").replace(/^\{[^\n]*product\.json\}$/m, () =>
    files.map((file) => `- ${file}`).join("\n"),
  );
  const text = fill(withFiles, { 项目目录: PROJECT_ROOT, 站点: options.site, 批次名: name });
  // 中文批次名转不出标识，用当前时分秒区分文件。
  const tag = slugify(name) || new Date().toISOString().slice(11, 19).replace(/:/g, "");
  return [write(`${today()}-review-${tag}.md`, text, `复核：${name}`, "reviewer")];
}

function main() {
  try {
    const options = parseArgs(process.argv.slice(2));
    const briefs =
      options.kind === "models"
        ? modelsBriefs(options)
        : options.kind === "product"
          ? productBriefs(options)
          : reviewBrief(options);
    const commands = briefs.map(
      (brief) =>
        `fleet run --role ${brief.role} --title "${brief.title}" --timeout ${String(brief.timeout)} --prompt-file "${brief.path}"`,
    );
    process.stdout.write(
      `已写好 ${String(briefs.length)} 份任务书。派出去并记账：node .claude/skills/wiki-collect/tools/round.mjs dispatch --site ${options.site} ${briefs.map((brief) => `"${brief.path}"`).join(" ")}\n` +
        `或者逐个手动派：\n${commands.join("\n")}\n`,
    );
  } catch (error) {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  }
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
