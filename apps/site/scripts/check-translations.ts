// 翻译体检（给翻译的人交稿前自己跑）：对照一种语言的模板界面文字和站点文字，列出必须改的问题和还没翻的句子。
// 用法（仓库根目录）：pnpm tsx apps/site/scripts/check-translations.ts --site grinders --locale de
// 构建网站时也会跑同样的检查，有必须改的问题构建直接失败。
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { mergeMessages } from "../src/lib/i18n/messages";
import { checkTranslation } from "../src/lib/i18n/translation-check";
import type { MessageTree } from "../src/lib/site/schema";

const siteRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = path.resolve(siteRoot, "..", "..");

function option(name: string): string {
  const index = process.argv.indexOf(`--${name}`);
  const value = index === -1 ? undefined : process.argv[index + 1];
  if (value === undefined) throw new Error(`缺少 --${name}，例如 --site grinders --locale de`);
  return value;
}

function readTree(file: string): MessageTree {
  if (!existsSync(file)) throw new Error(`没有这个文件：${file}`);
  return JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, "")) as MessageTree;
}

const siteId = option("site");
const locale = option("locale");
const siteConfig = readTree(path.join(repoRoot, "sites", siteId, "site.json")) as unknown as {
  defaultLocale: string;
  locales: { code: string; tag: string }[];
};
const tag = siteConfig.locales.find((item) => item.code === locale)?.tag ?? locale;
const templateSource = path.join(siteRoot, "src", "locales", "en.json");
const siteSource = path.join(repoRoot, "sites", siteId, "locales", `${siteConfig.defaultLocale}.json`);
const pairs = [
  {
    label: "模板界面文字",
    source: templateSource,
    target: path.join(siteRoot, "src", "locales", `${locale}.json`),
    known: [templateSource],
  },
  {
    label: "站点文字",
    source: siteSource,
    target: path.join(repoRoot, "sites", siteId, "locales", `${locale}.json`),
    // 站点的译文也可以改写模板里的句子（例如某种语言的语法需要）。
    known: [templateSource, siteSource],
  },
];

let failed = false;
for (const pair of pairs) {
  if (!existsSync(pair.target)) {
    process.stdout.write(`${pair.label}（${path.relative(repoRoot, pair.target)}）：还没有这个文件\n`);
    continue;
  }
  const known = mergeMessages(...pair.known.map(readTree));
  const report = checkTranslation(readTree(pair.source), readTree(pair.target), tag, known);
  process.stdout.write(`${pair.label}（${path.relative(repoRoot, pair.target)}）：`);
  process.stdout.write(`必须改 ${String(report.problems.length)} 处，还没翻 ${String(report.missing.length)} 句\n`);
  report.problems.forEach((problem) => process.stdout.write(`  ✗ ${problem}\n`));
  report.missing.slice(0, 40).forEach((key) => process.stdout.write(`  · 没翻：${key}\n`));
  if (report.missing.length > 40) process.stdout.write(`  · ……还有 ${String(report.missing.length - 40)} 句\n`);
  if (report.problems.length > 0) failed = true;
}
process.exitCode = failed ? 1 : 0;
