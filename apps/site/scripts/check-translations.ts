// 翻译体检（给翻译的人交稿前自己跑，翻译工具验收和查漏时也跑）：对照一种语言的模板界面文字和站点文字，
// 列出必须改的问题、还没翻的句子、原文改过而译文还是旧的句子（过期，靠 translated-from 里的来源记录）；
// 再对照导出的产品数据，列出还没有译文的数据原话和国家写法。
// 用法（仓库根目录）：
//   pnpm tsx apps/site/scripts/check-translations.ts --site <站点> --locale de
//   pnpm tsx apps/site/scripts/check-translations.ts --site <站点> --locale all     默认语言以外的全部语言
//   加 --json <文件> 把结果按机器能读的格式写到文件，翻译工具靠它拆活
// 构建网站时也会跑同样的句子检查，有必须改的问题构建直接失败；数据原话和国家写法漏了只提醒，不影响构建。
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { mergeMessages, lookupEntry } from "../src/lib/i18n/messages";
import { checkTranslation } from "../src/lib/i18n/translation-check";
import { checkSources } from "../src/lib/i18n/translation-sources";
import { missingCountryCodes, missingValuePhrases, type ValuePhrase } from "../src/lib/i18n/value-phrases";
import type { MessageTree } from "../src/lib/site/schema";
import {
  loadExportedData,
  loadSiteConfig,
  localeTag,
  option,
  optionalOption,
  readTreeIfExists,
  repoRoot,
  siteFile,
  siteLedgerFile,
  templateFile,
  templateLedgerFile,
} from "./translation-files";

interface FileReport {
  label: string;
  file: string;
  exists: boolean;
  problems: string[];
  missing: string[];
  missingPaths: string[][];
  /** 原文改过、译文还是旧的句子（键，用点连起来）。 */
  stale: string[];
  stalePaths: string[][];
  /** 有译文、但没记过是照哪句原文翻的句数（手写或手改的），查不了过期。 */
  unrecorded: number;
}

interface LocaleReport {
  locale: string;
  tag: string;
  ui: FileReport;
  site: FileReport;
  /** null：没法查（数据没导出，或导出的是别的站）。 */
  values: { total: number; missing: ValuePhrase[] } | null;
  countries: { missing: string[]; codes: string[] } | null;
  /** 数据没法查的原因。 */
  dataNote: string | null;
}

const siteId = option("site");
const config = loadSiteConfig(siteId);
const requested = option("locale");
const locales = (
  requested === "all"
    ? config.locales.map((item) => item.code).filter((code) => code !== config.defaultLocale)
    : [requested]
).map((code) => ({ code, tag: localeTag(config, code) }));

const templateSource = readTreeIfExists(templateFile("en"));
const siteSource = readTreeIfExists(siteFile(siteId, config.defaultLocale));
const data = loadExportedData(siteId);

function fileReport(
  label: string,
  source: MessageTree,
  file: string,
  ledgerFile: string,
  tag: string,
  known: MessageTree,
): FileReport {
  const target = readTreeIfExists(file);
  const report = checkTranslation(source, target, tag, known);
  const sources = checkSources(source, target, readTreeIfExists(ledgerFile));
  return {
    label,
    file: path.relative(repoRoot, file),
    exists: Object.keys(target).length > 0,
    problems: report.problems,
    missing: report.missing,
    missingPaths: report.missingPaths,
    stale: sources.stale.map((at) => at.join(".")),
    stalePaths: sources.stale,
    unrecorded: sources.unrecorded.length,
  };
}

function checkLocale({ code, tag }: { code: string; tag: string }): LocaleReport {
  const siteTree = readTreeIfExists(siteFile(siteId, code));
  const templateTree = readTreeIfExists(templateFile(code));
  const base = {
    locale: code,
    tag,
    // 站点的译文也可以改写模板里的句子（例如某种语言的语法需要），所以站点文字的「已知句子」是模板加站点两份原文。
    ui: fileReport("模板界面文字", templateSource, templateFile(code), templateLedgerFile(code), tag, templateSource),
    site: fileReport(
      "站点文字",
      siteSource,
      siteFile(siteId, code),
      siteLedgerFile(siteId, code),
      tag,
      mergeMessages(templateSource, siteSource),
    ),
  };
  if ("reason" in data) return { ...base, values: null, countries: null, dataNote: data.reason };
  const inSentence = lookupEntry(mergeMessages(templateTree, siteTree), ["countries", "inSentence"]);
  return {
    ...base,
    values: { total: data.phrases.length, missing: missingValuePhrases(data.phrases, siteTree["values"]) },
    countries: { missing: missingCountryCodes(data.countryCodes, inSentence), codes: [...data.countryCodes].sort() },
    dataNote: null,
  };
}

const SHOWN = 40;

function print(report: LocaleReport): void {
  const out = (text: string) => process.stdout.write(`${text}\n`);
  if (locales.length > 1) out(`== ${report.locale}（${report.tag}）`);
  for (const part of [report.ui, report.site]) {
    const note = part.exists ? "" : "，文件还没有";
    out(
      `${part.label}（${part.file}）：必须改 ${String(part.problems.length)} 处，还没翻 ${String(part.missing.length)} 句，过期 ${String(part.stale.length)} 句${note}`,
    );
    part.problems.forEach((problem) => out(`  ✗ ${problem}`));
    part.missing.slice(0, SHOWN).forEach((key) => out(`  · 没翻：${key}`));
    if (part.missing.length > SHOWN) out(`  · ……还有 ${String(part.missing.length - SHOWN)} 句`);
    part.stale.slice(0, SHOWN).forEach((key) => out(`  · 过期：${key}（原文改过，译文还是旧的）`));
    if (part.stale.length > SHOWN) out(`  · ……还有 ${String(part.stale.length - SHOWN)} 句过期`);
    if (part.unrecorded > 0) {
      out(
        `  · 有 ${String(part.unrecorded)} 句译文没记过是照哪句原文翻的（手写或手改的），查不了过期；确认都对得上现在的原文后运行 pnpm wiki translate baseline`,
      );
    }
  }
  if (report.values === null || report.countries === null) {
    out(`数据原话和国家写法：没查（${report.dataNote ?? ""}）`);
    return;
  }
  const { values, countries } = report;
  out(`数据原话：共 ${String(values.total)} 条，还没有译文 ${String(values.missing.length)} 条`);
  values.missing
    .slice(0, SHOWN)
    .forEach((phrase) => out(`  · 没译：${phrase.value}（${phrase.parameter}，${String(phrase.products)} 款）`));
  if (values.missing.length > SHOWN) out(`  · ……还有 ${String(values.missing.length - SHOWN)} 条`);
  if (countries.missing.length > 0) {
    out(
      `国家名在句子里的写法：数据里有 ${String(countries.missing.length)} 个国家表里没写：${countries.missing.join("、")}`,
    );
  }
}

const reports = locales.map(checkLocale);
reports.forEach(print);
if (reports.length === 0) process.stdout.write("这个站只开了默认语言，没有要查的\n");

const jsonFile = optionalOption("json");
if (jsonFile !== undefined) {
  mkdirSync(path.dirname(path.resolve(jsonFile)), { recursive: true });
  writeFileSync(path.resolve(jsonFile), `${JSON.stringify({ site: siteId, locales: reports }, null, 2)}\n`);
}
process.exitCode = reports.some((report) => report.ui.problems.length > 0 || report.site.problems.length > 0) ? 1 : 0;
