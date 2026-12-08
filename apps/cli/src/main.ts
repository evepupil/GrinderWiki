#!/usr/bin/env node
import { runBackup } from "./commands/backup.js";
import { checkFile, formatCheckedFile } from "./commands/check.js";
import { runDeploy } from "./commands/deploy.js";
import { runExport, sourceAgeReport, translationDebtLines } from "./commands/export.js";
import { runFacts } from "./commands/facts.js";
import { runIngest } from "./commands/ingest.js";
import { runReleaseData } from "./commands/release-data.js";
import { runRemove } from "./commands/remove.js";
import { formatStatus, runStatus } from "./commands/status.js";
import { TRANSLATE_USAGE, runTranslate } from "./commands/translate.js";
import { collectInputFiles } from "./input-files.js";
import { errorMessage, loadSiteContext, parseSiteId } from "./site-config.js";

// 本机数据命令入口：pnpm wiki <命令> --site <站点> ...

const USAGE = [
  "用法：",
  "  pnpm wiki check  --site <站点> (--file <资料文件>... | --dir <目录>...)  只检查，不写主库",
  "  pnpm wiki ingest --site <站点> (--file <资料文件>... | --dir <目录>...)  检查后写进主库",
  "  pnpm wiki facts  --site <站点> (--file <补参数文件>... | --dir <目录>...) [--replace] [--dry-run]  给已入库的产品补参数，不动图片和别的参数（已有的默认不动，--replace 才覆盖，--dry-run 只预览）",
  "  pnpm wiki backup --site <站点> [--out <新文件>]                          备份主库",
  "  pnpm wiki export --site <站点>                                          导出网站数据和网页图片，最后列出各语言的译文欠账",
  "  pnpm wiki status --site <站点> [--format json]                          按品牌看主库现状",
  "  pnpm wiki remove       --site <站点> --slug <型号标识>...                从主库删掉产品（删之前自动备份）",
  "  pnpm wiki deploy       --site <站点> [--preview] [--dry-run] [--allow-untranslated] [--skip-data-release]  发布到 Cloudflare Workers（--preview 只传预览版本，--dry-run 只体检不上传，--allow-untranslated 已上线的语言有译文欠账也照发，--skip-data-release 跳过数据集 GitHub Release）",
  "  pnpm wiki release-data --site <站点> [--dry-run] [--tag <标签>] [--force]  打包构建产物里的数据集与 AI 索引并发布到 GitHub Release（--dry-run 只校验与预演，--tag 指定标签，--force 内容未变也强制发版）",
  TRANSLATE_USAGE,
].join("\n");

interface Options {
  readonly site: string | undefined;
  readonly files: readonly string[];
  readonly dirs: readonly string[];
  readonly out: string | undefined;
  readonly slugs: readonly string[];
  /** 现状的输出格式：不写是 Markdown，json 给工具用。 */
  readonly format: "json" | undefined;
  /** 发布到预览分支，不动正式版本。 */
  readonly preview: boolean;
  /** 发布时只导出、构建、体检，不上传。 */
  readonly dryRun: boolean;
  /** 补参数时覆盖已有的参数。 */
  readonly replace: boolean;
  /** 已上线的语言还有译文欠账也照发（默认会拦住）。 */
  readonly allowUntranslated: boolean;
  /** 手动指定 GitHub Release 版本标签。 */
  readonly tag: string | undefined;
  /** 数据集内容未变也强制发布。 */
  readonly force: boolean;
  /** 发布网站后跳过自动触发数据集 GitHub Release。 */
  readonly skipDataRelease: boolean;
}

function parseOptions(args: readonly string[]): Options {
  let site: string | undefined;
  let out: string | undefined;
  let format: "json" | undefined;
  let tag: string | undefined;
  let preview = false;
  let dryRun = false;
  let replace = false;
  let allowUntranslated = false;
  let force = false;
  let skipDataRelease = false;
  const files: string[] = [];
  const dirs: string[] = [];
  const slugs: string[] = [];
  for (let index = 0; index < args.length; index += 1) {
    const flag = args[index];
    if (flag === "--preview") {
      preview = true;
      continue;
    }
    if (flag === "--dry-run") {
      dryRun = true;
      continue;
    }
    if (flag === "--replace") {
      replace = true;
      continue;
    }
    if (flag === "--allow-untranslated") {
      allowUntranslated = true;
      continue;
    }
    if (flag === "--force") {
      force = true;
      continue;
    }
    if (flag === "--skip-data-release") {
      skipDataRelease = true;
      continue;
    }
    const value = args[index + 1];
    if (value === undefined || value.startsWith("--")) throw new Error(`${String(flag)} 后面要跟一个值`);
    index += 1;
    switch (flag) {
      case "--site":
        site = value;
        break;
      case "--file":
        files.push(value);
        break;
      case "--dir":
        dirs.push(value);
        break;
      case "--out":
        out = value;
        break;
      case "--slug":
        slugs.push(value);
        break;
      case "--tag":
        tag = value;
        break;
      case "--format":
        if (value !== "json") throw new Error("--format 只能是 json");
        format = value;
        break;
      default:
        throw new Error(`不认识的参数：${String(flag)}`);
    }
  }
  return {
    site,
    files,
    dirs,
    out,
    slugs,
    format,
    preview,
    dryRun,
    replace,
    allowUntranslated,
    tag,
    force,
    skipDataRelease,
  };
}

async function main(argv: readonly string[]): Promise<number> {
  const [command, ...rest] = argv;
  if (command === undefined || command === "help" || command === "--help" || command === "-h") {
    process.stdout.write(`${USAGE}\n`);
    return command === undefined ? 1 : 0;
  }

  // 翻译派活有自己的一套参数（--locale、--lane……），不走下面这套数据命令的解析。
  if (command === "translate") return runTranslate(rest);

  const options = parseOptions(rest);
  const site = loadSiteContext(parseSiteId(options.site));

  switch (command) {
    case "check": {
      const results = await Promise.all(
        collectInputFiles(options.files, options.dirs).map((file) => checkFile(site, file)),
      );
      for (const result of results) process.stdout.write(`${formatCheckedFile(result, site.projectRoot)}\n`);
      const failed = results.filter((result) => result.problems.length > 0).length;
      process.stdout.write(
        `\n共 ${String(results.length)} 个文件，${String(results.length - failed)} 个合格，${String(failed)} 个不合格\n`,
      );
      return failed > 0 ? 1 : 0;
    }
    case "ingest": {
      const lines = await runIngest(site, collectInputFiles(options.files, options.dirs));
      for (const line of lines) process.stdout.write(`${line.message}\n`);
      const count = (status: string): number => lines.filter((line) => line.status === status).length;
      process.stdout.write(
        `\n入库 ${String(count("saved"))} 个，跳过 ${String(count("skipped"))} 个，失败 ${String(count("failed"))} 个\n`,
      );
      return count("failed") > 0 ? 1 : 0;
    }
    case "facts": {
      const lines = runFacts(site, collectInputFiles(options.files, options.dirs), {
        replace: options.replace,
        dryRun: options.dryRun,
      });
      for (const line of lines) process.stdout.write(`${line.message}\n`);
      const failed = lines.filter((line) => line.status === "failed").length;
      if (failed > 0) process.stdout.write(`\n有 ${String(failed)} 个文件没补成功\n`);
      return failed > 0 ? 1 : 0;
    }
    case "backup": {
      process.stdout.write(`备份写到：${await runBackup(site, options.out)}\n`);
      return 0;
    }
    case "export": {
      const result = await runExport(site);
      process.stdout.write(`导出 ${String(result.exported)} 款到网站数据，跳过 ${String(result.skipped.length)} 款\n`);
      for (const skipped of result.skipped)
        process.stdout.write(`  - ${skipped.slug}：${skipped.reasons.join("；")}\n`);
      if (result.hiddenImages > 0) process.stdout.write(`images.json 藏起 ${String(result.hiddenImages)} 张产品图\n`);
      for (const problem of result.imageProblems) process.stdout.write(`  ! images.json ${problem}\n`);
      for (const line of sourceAgeReport(site, result.sourceAges)) process.stdout.write(`${line}\n`);
      for (const line of translationDebtLines(site)) process.stdout.write(`${line}\n`);
      return 0;
    }
    case "remove": {
      const result = await runRemove(site, options.slugs);
      process.stdout.write(`删之前的备份：${result.backupPath}\n`);
      for (const slug of result.removed) process.stdout.write(`已删：${slug}\n`);
      for (const slug of result.missing) process.stdout.write(`主库里没有：${slug}\n`);
      return result.missing.length > 0 ? 1 : 0;
    }
    case "status": {
      const status = runStatus(site);
      process.stdout.write(`${options.format === "json" ? JSON.stringify(status, null, 2) : formatStatus(status)}\n`);
      return 0;
    }
    case "deploy": {
      const result = await runDeploy(
        site,
        {
          preview: options.preview,
          dryRun: options.dryRun,
          allowUntranslated: options.allowUntranslated,
          skipDataRelease: options.skipDataRelease,
        },
        (line) => process.stdout.write(`${line}\n`),
      );
      const checks = [...result.smoke, ...result.originSmoke];
      for (const check of checks) {
        process.stdout.write(`  ${check.ok ? "通过" : "不通过"}  ${check.url}  ${check.detail}\n`);
      }
      for (const note of result.notes) process.stdout.write(`  · ${note}\n`);
      if (result.indexNow !== null) process.stdout.write(`  · 通知搜索引擎：${result.indexNow.detail}\n`);
      if (result.datasetRelease !== null) {
        process.stdout.write(`  · 数据集发布：${result.datasetRelease.detail}\n`);
      }
      const checkFailed = checks.filter((check) => !check.ok).length;
      const failed =
        checkFailed + (result.indexNow?.ok === false ? 1 : 0) + (result.datasetRelease?.ok === false ? 1 : 0);
      if (result.deploymentUrl === null) return 0;
      process.stdout.write(`\n这次上传：${result.deploymentUrl}\n固定网址：${String(result.stableUrl)}\n`);
      if (failed === 0) {
        process.stdout.write("线上抽查全部通过\n");
      } else if (checkFailed === 0) {
        process.stdout.write(`线上抽查通过，但发布后置步骤有 ${String(failed)} 项失败\n`);
      } else {
        process.stdout.write(`有 ${String(failed)} 项不通过\n`);
      }
      return failed === 0 ? 0 : 1;
    }
    case "release-data": {
      const result = await runReleaseData(
        site,
        { dryRun: options.dryRun, tag: options.tag, force: options.force },
        (line) => process.stdout.write(`${line}\n`),
      );
      if (result.status === "published") {
        process.stdout.write(`\n数据集已发布：${result.url}\n`);
      }
      return 0;
    }
    default:
      process.stderr.write(`不认识的命令：${command}\n${USAGE}\n`);
      return 1;
  }
}

main(process.argv.slice(2)).then(
  (code) => {
    process.exitCode = code;
  },
  (error: unknown) => {
    process.stderr.write(`${errorMessage(error)}\n`);
    process.exitCode = 1;
  },
);
