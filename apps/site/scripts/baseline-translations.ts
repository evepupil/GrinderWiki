// 给一种语言现有的译文补记「是照哪句原文翻的」（来源记录，用来查原文改过的过期译文）。
// 只在确认现有译文都对得上现在的原文时运行：第一次启用来源记录时，或者手改了译文之后。
// 用法（仓库根目录）：
//   pnpm tsx apps/site/scripts/baseline-translations.ts --site <站点> --locale de --lane ui|site [--only <点连起来的路径>]
//   --only 写了就只记这一处或这一组（例如 product.imageAlt），别的过期的句子不会被一并放过
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { baselineSources } from "../src/lib/i18n/translation-sources";
import {
  loadSiteConfig,
  option,
  optionalOption,
  readTreeIfExists,
  repoRoot,
  siteFile,
  siteLedgerFile,
  templateFile,
  templateLedgerFile,
} from "./translation-files";

const siteId = option("site");
const locale = option("locale");
const lane = option("lane");
if (lane !== "ui" && lane !== "site") throw new Error("--lane 只能是 ui 或 site（数据原话不记来源）");
const config = loadSiteConfig(siteId);
if (lane === "ui" && locale === "en") throw new Error("模板界面文字的原文是英语，不用记");
if (lane === "site" && locale === config.defaultLocale) throw new Error("站点默认语言的文字是原文，不用记");

const source = readTreeIfExists(lane === "ui" ? templateFile("en") : siteFile(siteId, config.defaultLocale));
const translated = readTreeIfExists(lane === "ui" ? templateFile(locale) : siteFile(siteId, locale));
const ledgerFile = lane === "ui" ? templateLedgerFile(locale) : siteLedgerFile(siteId, locale);

const sources = baselineSources(source, translated, readTreeIfExists(ledgerFile), optionalOption("only"));
mkdirSync(path.dirname(ledgerFile), { recursive: true });
writeFileSync(ledgerFile, `${JSON.stringify(sources, null, 2)}\n`);
process.stdout.write(`已记下 ${path.relative(repoRoot, ledgerFile)}\n`);
