import path from "node:path";
import type { LanguageProfile } from "./profile.js";
import { termLines, type SiteNotes } from "./notes.js";
import { fillTemplate, readTemplate, toPosix } from "./template.js";
import { LANE_LABELS, type Lane } from "./types.js";

// 把模板、语言档案和站点的翻译说明拼成任务书。拼出来的是 Markdown 文字，写文件和派活在别处。

export interface BriefContext {
  readonly projectRoot: string;
  readonly siteId: string;
  readonly siteName: string;
  readonly profile: LanguageProfile;
  readonly notes: SiteNotes;
}

/** 任务书里让苦工自己验稿的命令。 */
export function verifyCommand(siteId: string, locale: string, lane: Lane): string {
  return `pnpm wiki translate verify --site ${siteId} --locale ${locale} --lane ${lane}`;
}

/** 这种语言的别的要求：语言档案里的，加上这个站对这种语言的补充。 */
function languageNotes(context: BriefContext): string[] {
  return [...context.profile.notes, ...(context.notes.notes[context.profile.code] ?? [])];
}

function numbered(items: readonly string[], start: number): string {
  return items.map((item, index) => `${String(start + index)}. ${item}`).join("\n");
}

/** 句子怎么写的通用规则（ICU 格式、语气、数字单位），加上这种语言的别的要求。 */
export function translationRules(context: BriefContext): string {
  const { profile } = context;
  const rules = [
    [
      "句子是 ICU 消息格式（一种带变量的句子写法）：",
      "   - 花括号里的变量名原样保留，例如 `{count}`、`{name}`、`{site}`、`{nounOther}`，可以挪位置，不能翻译或改名；",
      "   - 选择句 `{x, select, yes {…} other {…}}` 里的选项名（yes、other、flat、manual……）原样保留，只翻花括号里的文字；",
      `   - 单复数句 \`{count, plural, one {# …} other {# …}}\` 里的 \`#\` 代表数字，保留；${profile.plural}；`,
      "   - 标签 `<link>…</link>`、`<b>…</b>` 原样保留，只翻中间的文字；",
      "   - 需要撇号时写弯撇号 `’`，不要写直撇号 `'`（直撇号在这种格式里有特殊含义）。",
    ].join("\n"),
    `语气：${profile.address}。界面文字要短，照这门语言的大网站（例如 Airbnb 的${profile.name}版）的习惯。`,
    `数字和单位由网站按语言排好（${profile.name}版只显示公制），句子里不要自己写数字、不要换算。`,
    ...languageNotes(context),
  ];
  return `## 翻译规则\n\n${numbered(rules, 1)}`;
}

/** 数据原话这一路的别的要求，接在模板里已有的 4 条规则后面。 */
function valueNotes(context: BriefContext): string {
  const notes = languageNotes(context);
  return notes.length === 0 ? "" : `${numbered(notes, 5)}\n`;
}

/** 复核时按条列出的别的要求。 */
function reviewNotes(context: BriefContext): string {
  const notes = languageNotes(context);
  return notes.length === 0 ? "（没有）" : notes.map((note) => `- ${note}`).join("\n");
}

function glossary(context: BriefContext): string {
  const lines = termLines(context.notes, context.profile.code);
  return lines.length > 0
    ? `这个站已经定下的固定译法，全文统一用它们：\n\n${lines.join("\n")}`
    : `这个站还没有定下的固定译法。你用到的专业术语，按${context.profile.name}咖啡圈和零售商常用的说法翻，全文统一，并在回报里列出来（英文 → 译法）。`;
}

function background(context: BriefContext): string {
  const about = context.notes.about ?? `这是 ${context.siteName} 的产品参数百科网站。`;
  return `- ${about}`;
}

/** 新开一种语言时，模板界面文字里按这门语言的习惯填值的几项（按习惯填，不逐句翻译）。 */
export interface SpecialItem {
  readonly path: string;
  readonly text: string;
}

/** countryCodes 是数据里出现的国家代码；这门语言要写国家名的句中写法时，照这张清单列。 */
export function specialItems(profile: LanguageProfile, countryCodes: readonly string[]): readonly SpecialItem[] {
  return [
    {
      path: "grammar.lowercaseNames",
      text: `\`grammar.lowercaseNames\`：写 ${JSON.stringify(profile.lowercaseNames)}（参数名放进句子中间时要不要转小写）；`,
    },
    {
      path: "format.listSeparator",
      text: `\`format.listSeparator\`：写 ${JSON.stringify(profile.listSeparator)}（列举几项时的分隔符）；`,
    },
    {
      path: "glossary.alphabet",
      text: `\`glossary.alphabet\`：写 ${JSON.stringify(profile.glossaryAlphabet)}（术语表按字母分组用的字母表；空字符串表示不分组）；`,
    },
    {
      path: "units",
      text: `\`units\`：lb、oz、kg、g、in、mm 写这门语言的单位符号（一般不变）；另外加一项 \`"rpm": ${JSON.stringify(profile.rpm)}\`；`,
    },
    {
      path: "countries.inSentence",
      text:
        profile.countries === null
          ? "`countries.inSentence`：这门语言不用写，省略这一组（网站直接用系统自带的国家名）；"
          : `\`countries.inSentence\`：原文只列了英语里要加 the 的国家；这门语言的版本列出下面这 ${String(countryCodes.length)} 个国家代码，每个写「国家名放进句子里」的写法：${countryCodes.join(" ")}。${profile.countries}；`,
    },
    ...(Object.keys(profile.countryNames).length === 0
      ? []
      : [
          {
            path: "countryNames",
            text: `\`countryNames\`：只写要和系统自带国家名不同的国家，每项写成「国家代码: 写法」：${Object.entries(
              profile.countryNames,
            )
              .map(([code, name]) => `${code} 写「${name}」`)
              .join("、")}；其余国家用系统自带的名字，不用写；`,
          },
        ]),
    {
      path: "noun",
      text: "`noun`：模板默认的产品统称，翻成这门语言里「产品」的说法（one 单数、other 复数、a 带不定冠词的单数、title 放在导航和标题里的复数、titleOne 放在表头里的单数；没有单复数区别的语言几项可以写一样）。",
    },
  ];
}

function specialBlock(profile: LanguageProfile, paths: readonly string[], countryCodes: readonly string[]): string {
  const items = specialItems(profile, countryCodes).filter((item) => paths.includes(item.path));
  if (items.length === 0) return "";
  return `## 按${profile.name}单独写的几项\n\n这几项按这门语言的习惯填值，结果文件里都要有：\n\n${items.map((item) => `- ${item.text}`).join("\n")}\n`;
}

export interface LaneBriefInput {
  readonly locale: string;
  readonly lane: Lane;
  readonly sourceFile: string;
  readonly resultFile: string;
  readonly count: number;
  /** 模板界面文字这一路里，译文文件还没有、要交代苦工按习惯填的那几项（见 specialItems）的路径。 */
  readonly specialPaths: readonly string[];
  /** 数据里的国家代码，国家名的句中写法那一项用。 */
  readonly countryCodes: readonly string[];
  /** 这一路里英语原文改过、译文文件里已有旧译文要重翻的句子数；不写算 0。 */
  readonly staleCount?: number;
}

/** 重翻的句子（原文改过）和新句子混在同一份待翻稿里，要告诉苦工旧译文作废。 */
function retranslateNote(count: number): string {
  return count > 0
    ? `其中 ${String(count)} 处的英语原文改过了，译文文件里已有的旧译文作废，按待翻文件里的新原文重翻，不要沿用旧译文。`
    : "";
}

const LANE_TEMPLATES: Readonly<Record<Lane, string>> = {
  ui: "任务书-模板界面文字.md",
  site: "任务书-站点文字.md",
  values: "任务书-数据原话.md",
};

export function laneBrief(context: BriefContext, input: LaneBriefInput): string {
  const { profile } = context;
  return fillTemplate(readTemplate(context.projectRoot, LANE_TEMPLATES[input.lane]), {
    语言名: profile.name,
    语言代码: profile.code,
    读者: profile.market,
    项目目录: toPosix(context.projectRoot),
    待翻文件: toPosix(input.sourceFile),
    模板译文文件: toPosix(path.join(context.projectRoot, "apps", "site", "src", "locales", `${input.locale}.json`)),
    结果文件: toPosix(input.resultFile),
    处数: String(input.count),
    重翻说明: retranslateNote(input.staleCount ?? 0),
    翻译规则: translationRules(context),
    单独写的几项: specialBlock(profile, input.specialPaths, input.countryCodes),
    站点背景: background(context),
    术语表: glossary(context),
    语言特别说明: valueNotes(context),
    验证命令: verifyCommand(context.siteId, input.locale, input.lane),
  });
}

export interface ReviewPair {
  readonly lane: Lane;
  /** 原文（或原话清单）。 */
  readonly source: string;
  /** 译文。 */
  readonly translated: string;
  /** 数据原话只有一部分是这次新译的时：新译几项、一共几项，复核只挑新译的。 */
  readonly fresh?: { readonly count: number; readonly total: number };
}

export function reviewBrief(context: BriefContext, pairs: readonly ReviewPair[]): string {
  const files = pairs
    .map((pair, index) => {
      const head = `${String(index + 1)}. ${LANE_LABELS[pair.lane]}（路：${pair.lane}）`;
      // 数据原话的原文和译文在同一份对照表里。
      if (pair.source !== pair.translated) {
        return `${head}：原文 \`${toPosix(pair.source)}\`，译文 \`${toPosix(pair.translated)}\`。`;
      }
      if (pair.fresh === undefined) {
        return `${head}：对照表 \`${toPosix(pair.source)}\`，每项 { "original": 原话, "translation": 译文 }。`;
      }
      const { count, total } = pair.fresh;
      return `${head}：对照表 \`${toPosix(pair.source)}\`，每项 { "original": 原话, "translation": 译文, "new": 是不是这次新译的 }。只挑 new 为 true 的 ${String(count)} 项；其余 ${String(total - count)} 项以前复核过，只用来对照用词，不用再挑。`;
    })
    .join("\n");
  return fillTemplate(readTemplate(context.projectRoot, "任务书-复核.md"), {
    语言名: context.profile.name,
    读者: context.profile.market,
    复核文件: files,
    站点背景: background(context),
    术语表: glossary(context),
    语言特别说明: reviewNotes(context),
  });
}

/** 验收没通过时发回给苦工的话：检查命令列出的问题，原样交给他改。 */
export function returnBrief(
  context: BriefContext,
  locale: string,
  lane: Lane,
  resultFile: string,
  problems: readonly string[],
): string {
  return fillTemplate(readTemplate(context.projectRoot, "验收退回.md"), {
    问题清单: problems.map((problem) => `- ${problem}`).join("\n"),
    结果文件: toPosix(resultFile),
    验证命令: verifyCommand(context.siteId, locale, lane),
  });
}

/** 苦工超时还没交报告时，取消后接着发给它的话。 */
export function wrapUpBrief(projectRoot: string): string {
  return readTemplate(projectRoot, "催收尾.md");
}

export interface FixItem {
  readonly key: string;
  readonly current: string;
  readonly problem: string;
  readonly suggestion: string;
}

export function fixBrief(
  context: BriefContext,
  locale: string,
  lane: Lane,
  resultFile: string,
  items: readonly FixItem[],
): string {
  const list = items
    .map(
      (item, index) =>
        `${String(index + 1)}. 键 \`${item.key}\`\n   现在：${item.current}\n   问题：${item.problem}\n   建议：${item.suggestion}`,
    )
    .join("\n");
  return fillTemplate(readTemplate(context.projectRoot, "返工说明.md"), {
    问题清单: list,
    结果文件: toPosix(resultFile),
    验证命令: verifyCommand(context.siteId, locale, lane),
  });
}
