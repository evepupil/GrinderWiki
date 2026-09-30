import { readFileSync } from "node:fs";
import path from "node:path";

// 任务书模板：翻译 skill 的 templates/ 里的 Markdown，空位写成 <<名字>>，由工具填。

export function readTemplate(projectRoot: string, name: string): string {
  const text = readFileSync(path.join(projectRoot, ".claude", "skills", "wiki-translate", "templates", name), "utf8");
  // 模板开头那行给人看的提示不发给苦工。
  return text.replace(/^> 工具填好[^\n]*\n\n/m, "");
}

/** 把模板里的 <<名字>> 换成值；模板里还有没填的空就报错，免得把空位原样发给苦工。 */
export function fillTemplate(template: string, values: Readonly<Record<string, string>>): string {
  let result = template;
  for (const [name, value] of Object.entries(values)) result = result.split(`<<${name}>>`).join(value);
  const left = result.match(/<<[^<>\n]{1,30}>>/g);
  if (left !== null) throw new Error(`任务书模板里还有没填的空：${[...new Set(left)].join("、")}`);
  return result;
}

/** 路径写成正斜杠，任务书里好读，苦工在哪个系统上都认。 */
export function toPosix(file: string): string {
  return file.replaceAll("\\", "/");
}
