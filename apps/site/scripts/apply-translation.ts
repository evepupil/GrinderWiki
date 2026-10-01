// 把苦工交来的一份译文稿并进这种语言的译文文件：合并、逐句对照原文检查，没有问题才写文件。
// 用法（仓库根目录）：
//   pnpm tsx apps/site/scripts/apply-translation.ts --site <站点> --locale zh --lane ui|site|values --result <稿子.json>
//   加 --dry-run 只检查，不写文件（苦工交稿前自己验）；加 --json 按机器能读的格式输出（翻译工具用）
// 三路稿子：ui 是模板界面文字，site 是站点文字，values 是数据原话对照表（键是原话，值是译文）。
// 并入 ui、site 时，也把这几句「照哪句原文翻的」记进译文文件旁边的 translated-from/<语言>.json（来源记录，用来查过期）。
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { mergeMessages } from "../src/lib/i18n/messages";
import { applyTranslation, type TranslationLane } from "../src/lib/i18n/translation-apply";
import type { ValuePhrase } from "../src/lib/i18n/value-phrases";
import {
  hasFlag,
  loadExportedData,
  loadSiteConfig,
  localeTag,
  option,
  readJson,
  readTreeIfExists,
  repoRoot,
  siteFile,
  siteLedgerFile,
  templateFile,
  templateLedgerFile,
} from "./translation-files";

const LANES: readonly TranslationLane[] = ["ui", "site", "values"];

function laneOption(): TranslationLane {
  const lane = option("lane");
  const found = LANES.find((item) => item === lane);
  if (found === undefined) throw new Error("--lane 只能是 ui、site 或 values");
  return found;
}

const siteId = option("site");
const locale = option("locale");
const lane = laneOption();
const config = loadSiteConfig(siteId);
// 模板的原文是英语，站点的原文是它的默认语言；原文本身不能当译文覆盖掉。
if (lane === "ui" && locale === "en") throw new Error("模板界面文字的原文是英语，不用翻");
if (lane !== "ui" && locale === config.defaultLocale) throw new Error("站点默认语言的文字是原文，不用翻");

const templateSource = readTreeIfExists(templateFile("en"));
const siteSource = readTreeIfExists(siteFile(siteId, config.defaultLocale));
const target = lane === "ui" ? templateFile(locale) : siteFile(siteId, locale);
const ledgerFile = lane === "ui" ? templateLedgerFile(locale) : siteLedgerFile(siteId, locale);

let phrases: readonly ValuePhrase[] = [];
if (lane === "values") {
  const data = loadExportedData(siteId);
  if ("reason" in data) throw new Error(`数据原话没法验：${data.reason}`);
  phrases = data.phrases;
}

const outcome = applyTranslation({
  lane,
  tag: localeTag(config, locale),
  source: lane === "ui" ? templateSource : siteSource,
  known: lane === "ui" ? templateSource : mergeMessages(templateSource, siteSource),
  current: readTreeIfExists(target),
  ledger: readTreeIfExists(ledgerFile),
  result: readJson(path.resolve(option("result"))),
  phrases,
});

const dryRun = hasFlag("dry-run");
if (outcome.ok && !dryRun) {
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, `${JSON.stringify(outcome.merged, null, 2)}\n`);
  // 数据原话这一路不记来源；界面文字和站点文字并入时，顺手记下这几句是照哪句原文翻的。
  if (lane !== "values") {
    mkdirSync(path.dirname(ledgerFile), { recursive: true });
    writeFileSync(ledgerFile, `${JSON.stringify(outcome.sources, null, 2)}\n`);
  }
}

if (hasFlag("json")) {
  const { ok, problems, warnings, changed, stillMissing } = outcome;
  const written = outcome.ok && !dryRun ? path.relative(repoRoot, target) : null;
  process.stdout.write(`${JSON.stringify({ ok, problems, warnings, changed, stillMissing, written })}\n`);
} else {
  const out = (text: string) => process.stdout.write(`${text}\n`);
  outcome.problems.forEach((problem) => out(`  ✗ ${problem}`));
  outcome.warnings.forEach((warning) => out(`  · 提醒：${warning}`));
  if (!outcome.ok) out(`不通过：必须改 ${String(outcome.problems.length)} 处，没有写文件`);
  else if (dryRun)
    out(
      `通过（只检查，没有写文件）：新写或改动 ${String(outcome.changed)} 处，还没翻 ${String(outcome.stillMissing)} 处`,
    );
  else
    out(
      `已并入 ${path.relative(repoRoot, target)}：新写或改动 ${String(outcome.changed)} 处，还没翻 ${String(outcome.stillMissing)} 处`,
    );
}
process.exitCode = outcome.ok ? 0 : 1;
