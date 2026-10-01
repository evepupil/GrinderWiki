import { publishedLocales } from "@wiki-forge/catalog";
import type { SiteContext } from "../site-config.js";
import { checkAllGaps, type LocaleGap } from "./gaps.js";
import { createLayout } from "./layout.js";
import { loadProfile } from "./profile.js";
import type { CommandRunner } from "./runner.js";

// 译文欠账：一种语言还有多少译文活没做完。导出数据后摆出来给数据那边看；
// 发布前拦住「已上线、欠账没清零」的语言。还没上线的语言只记账，不拦（上线前一次补齐，见 wiki-translate skill）。

export interface Debt {
  /** 句式写坏之类必须改的问题（界面文字和站点文字加起来）。 */
  readonly problems: number;
  /** 还没翻的句子。 */
  readonly missing: number;
  /** 原文改过、译文还是旧的句子。 */
  readonly stale: number;
  /** 数据里还没有译文的原话条数。 */
  readonly phrases: number;
  /** 数据里有、国家写法表里没写的国家个数。 */
  readonly countries: number;
  /** 数据没法查（还没导出，或导出的是别的站）的原因；有值时原话和国家两项没法算。 */
  readonly dataNote: string | null;
}

export function debtOf(gap: LocaleGap): Debt {
  return {
    problems: gap.ui.problems.length + gap.site.problems.length,
    missing: gap.ui.missingPaths.length + gap.site.missingPaths.length,
    stale: gap.ui.stalePaths.length + gap.site.stalePaths.length,
    phrases: gap.values?.missing.length ?? 0,
    countries: gap.countries?.missing.length ?? 0,
    dataNote: gap.values === null || gap.countries === null ? (gap.dataNote ?? "数据原话没法查") : null,
  };
}

/** 有欠账：有活没做完，或者数据没法查、没法确认做完了。 */
export function hasDebt(debt: Debt): boolean {
  return debt.problems + debt.missing + debt.stale + debt.phrases + debt.countries > 0 || debt.dataNote !== null;
}

/** 欠了什么，只列不为 0 的几项，给人看。 */
export function describeDebt(debt: Debt): string {
  const parts = [
    debt.problems > 0 ? `${String(debt.problems)} 处必须改` : "",
    debt.missing > 0 ? `还没翻 ${String(debt.missing)} 句` : "",
    debt.stale > 0 ? `过期 ${String(debt.stale)} 句` : "",
    debt.phrases > 0 ? `数据原话 ${String(debt.phrases)} 条没有译文` : "",
    debt.countries > 0 ? `${String(debt.countries)} 个国家没写句中写法` : "",
    debt.dataNote === null ? "" : `数据原话没法查（${debt.dataNote}）`,
  ];
  return parts.filter((part) => part !== "").join("、");
}

export interface DebtRow {
  readonly locale: string;
  /** 给人看的语言名，例如「德语」。 */
  readonly name: string;
  /** 已经标了上线。 */
  readonly published: boolean;
  readonly debt: Debt;
}

/** 导出数据后打印的欠账：没有欠账的语言不列；站点只开了默认语言时没有可说的。 */
export function debtLines(rows: readonly DebtRow[]): string[] {
  if (rows.length === 0) return [];
  const owing = rows.filter((row) => hasDebt(row.debt));
  if (owing.length === 0) return ["译文欠账：没有"];
  return [
    "译文欠账（还没上线的语言只记账，上线前一次补齐；已上线的语言不清零，发布会被拦住）：",
    ...owing.map((row) => `  ${row.name}${row.published ? "（已上线）" : ""}：${describeDebt(row.debt)}`),
  ];
}

/** 已经标了上线、还有欠账的语言，每种一行。还没上线的语言不进这次发布，欠账不碍事，不列。 */
export function liveDebtLines(rows: readonly DebtRow[]): string[] {
  return rows
    .filter((row) => row.published && hasDebt(row.debt))
    .map((row) => `  ${row.name}：${describeDebt(row.debt)}`);
}

/** 发布前的拦截：已上线的语言还有欠账就拦，返回要告诉用户的话；没有要拦的返回 null。 */
export function untranslatedBlock(siteId: string, rows: readonly DebtRow[]): string | null {
  const owing = liveDebtLines(rows);
  if (owing.length === 0) return null;
  return [
    "已上线的语言还有译文欠账，没有发布：",
    ...owing,
    `先补译再发布：pnpm wiki translate dispatch --site ${siteId} --locale all，pnpm wiki translate watch --site ${siteId} 等验收完，复核后重新发布。`,
    "带着欠账也要发布（欠账的地方网站会显示英语）：加 --allow-untranslated。",
  ].join("\n");
}

/** 给人看的语言名：语言档案里有就用它，没有就用站点配置里的名字、再没有用代码。 */
function languageName(context: SiteContext, locale: string): string {
  try {
    return loadProfile(context.projectRoot, locale).name;
  } catch {
    return context.site.locales.find((item) => item.code === locale)?.label ?? locale;
  }
}

/** 跑一遍体检，列出站点开了的、默认语言以外的每种语言的欠账。体检没跑出结果时抛错。 */
export function collectDebtRows(context: SiteContext, run: CommandRunner): DebtRow[] {
  // 站点只开了默认语言时没有要查的，不白跑一遍体检。
  if (context.site.locales.every((locale) => locale.code === context.site.defaultLocale)) return [];
  const gaps = checkAllGaps(context, run, createLayout(context.projectRoot, context.siteId));
  const published = new Set(publishedLocales(context.site).map((locale) => locale.code));
  return gaps.map((gap) => ({
    locale: gap.locale,
    name: languageName(context, gap.locale),
    published: published.has(gap.locale),
    debt: debtOf(gap),
  }));
}
