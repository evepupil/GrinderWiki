import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { SiteContext } from "../site-config.js";
import { laneBrief, specialItems, type BriefContext } from "./brief.js";
import type { LocaleGap } from "./gaps.js";
import type { TranslateLayout } from "./layout.js";
import { countLeaves, hasPath, subsetByPaths } from "./tree.js";
import { LANE_LABELS, isMessageTree, type Lane, type MessageTree } from "./types.js";

// 拆活：对照缺口，把这种语言还没翻的部分拆成三路，每路写一份「待翻的稿子」和一份任务书。
// 只写 .fleet 下的工作文件，不碰正式的译文文件，也不派活。

/** 拆活、复核只用到站点的这几样：站点标识、默认语言、两处译文文件夹。 */
export interface TranslateSite {
  readonly siteId: string;
  readonly defaultLocale: string;
  /** 模板自带的界面文字：apps/site/src/locales。 */
  readonly templateLocalesDirectory: string;
  /** 站点包里的文字：sites/<站点>/locales。 */
  readonly siteLocalesDirectory: string;
}

export function translateSiteOf(context: SiteContext): TranslateSite {
  return {
    siteId: context.siteId,
    defaultLocale: context.site.defaultLocale,
    templateLocalesDirectory: path.join(context.siteAppDirectory, "src", "locales"),
    siteLocalesDirectory: context.localesDirectory,
  };
}

export interface LanePlan {
  readonly lane: Lane;
  /** 要翻几处（数据原话是几条）；界面文字、站点文字里包括原文改过、要重翻的过期句子。 */
  readonly count: number;
  /** count 里有几处是过期句子（原文改过，译文文件里已有旧译文）；数据原话没有过期这回事。 */
  readonly stale: number;
  readonly sourceFile: string;
  readonly resultFile: string;
  readonly briefFile: string;
  /** 看板上的标题。 */
  readonly title: string;
  readonly timeoutMinutes: number;
}

export interface PlanResult {
  readonly plans: readonly LanePlan[];
  /** 没拆出活的路和原因（已经翻全了、没法查……）。 */
  readonly skipped: readonly { readonly lane: Lane; readonly reason: string }[];
}

/** 去掉文件开头的字节顺序标记（有些编辑器会加）。 */
function stripBom(text: string): string {
  return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}

export function readTree(file: string): MessageTree {
  if (!existsSync(file)) return {};
  const value: unknown = JSON.parse(stripBom(readFileSync(file, "utf8")));
  if (!isMessageTree(value)) throw new Error(`${file} 要写成一个 JSON 对象`);
  return value;
}

function writeJson(file: string, value: unknown): void {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
}

/** 界面文字和站点文字各自的原文、译文文件。 */
function messageFiles(site: TranslateSite, locale: string, lane: "ui" | "site") {
  return lane === "ui"
    ? {
        source: path.join(site.templateLocalesDirectory, "en.json"),
        target: path.join(site.templateLocalesDirectory, `${locale}.json`),
      }
    : {
        source: path.join(site.siteLocalesDirectory, `${site.defaultLocale}.json`),
        target: path.join(site.siteLocalesDirectory, `${locale}.json`),
      };
}

export interface PlanInput {
  readonly site: TranslateSite;
  readonly layout: TranslateLayout;
  readonly briefContext: BriefContext;
  readonly gap: LocaleGap;
  readonly lanes: readonly Lane[];
}

export function planLocale(input: PlanInput): PlanResult {
  const { site, layout, briefContext, gap } = input;
  const { locale } = gap;
  const plans: LanePlan[] = [];
  const skipped: { lane: Lane; reason: string }[] = [];
  const name = briefContext.profile.name;

  for (const lane of input.lanes) {
    const sourceFile = layout.sourceFile(locale, lane);
    const resultFile = layout.resultFile(locale, lane);
    const briefFile = layout.briefFile(locale, lane);
    const title = `翻译：${LANE_LABELS[lane]}（${name}，${site.siteId}）`;
    const base = {
      lane,
      sourceFile,
      resultFile,
      briefFile,
      title,
      timeoutMinutes: lane === "site" ? 40 : 30,
      stale: 0,
    };

    if (lane === "values") {
      if (gap.values === null) {
        skipped.push({ lane, reason: `没法查数据原话：${gap.dataNote ?? "数据没导出"}` });
        continue;
      }
      if (gap.values.missing.length === 0) {
        skipped.push({ lane, reason: `数据原话 ${String(gap.values.total)} 条都有译文了` });
        continue;
      }
      writeJson(sourceFile, gap.values.missing);
      writeFileSync(
        briefFile,
        laneBrief(briefContext, {
          locale,
          lane,
          sourceFile,
          resultFile,
          count: gap.values.missing.length,
          specialPaths: [],
          countryCodes: [],
        }),
      );
      plans.push({ ...base, count: gap.values.missing.length });
      continue;
    }

    const part = lane === "ui" ? gap.ui : gap.site;
    // 没翻的和过期的（原文改过、旧译文作废）都要翻，放进同一份待翻稿。
    const todo = [...part.missingPaths, ...part.stalePaths];
    if (todo.length === 0) {
      skipped.push({ lane, reason: `${LANE_LABELS[lane]}都翻全了` });
      continue;
    }
    const files = messageFiles(site, locale, lane);
    const subset = subsetByPaths(readTree(files.source), todo);
    const count = countLeaves(subset);
    writeJson(sourceFile, subset);
    // 模板界面文字里按语言习惯填值的几项，译文文件里还没有的才交代给苦工。
    const target = readTree(files.target);
    const specialPaths =
      lane === "ui"
        ? specialItems(briefContext.profile, []).flatMap((item) =>
            hasPath(target, item.path.split(".")) ? [] : [item.path],
          )
        : [];
    writeFileSync(
      briefFile,
      laneBrief(briefContext, {
        locale,
        lane,
        sourceFile,
        resultFile,
        count,
        specialPaths,
        countryCodes: gap.countries?.codes ?? [],
        staleCount: part.stalePaths.length,
      }),
    );
    plans.push({ ...base, count, stale: part.stalePaths.length });
  }
  return { plans, skipped };
}
