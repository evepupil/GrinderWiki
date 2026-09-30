import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type { SiteBundleInput } from "@wiki-forge/build";
import { readJsonFile, type SiteContext } from "./site-config.js";

// 读站点包里交给网站的部分：展示配置、各语言文字、站标。站点配置和品类定义在 loadSiteContext 里已经读过。

export interface SitePack extends SiteBundleInput {
  /** 网站图标（浏览器标签上的小图），brand/icon.svg。 */
  readonly favicon: string;
}

const BYTE_ORDER_MARK = /^\uFEFF/;

function readSvg(file: string): string {
  const text = readFileSync(file, "utf8").replace(BYTE_ORDER_MARK, "").trim();
  if (!/^<svg\b[\s\S]*<\/svg>$/.test(text)) throw new Error(`${file} 不是一个 SVG 文件`);
  return text;
}

function requiredSvg(file: string): string {
  if (!existsSync(file)) throw new Error(`站点包缺少 ${file}`);
  return readSvg(file);
}

function optionalSvg(file: string): string | null {
  return existsSync(file) ? readSvg(file) : null;
}

export function readSitePack(site: SiteContext): SitePack {
  const messages: Record<string, unknown> = {};
  if (existsSync(site.localesDirectory)) {
    for (const file of readdirSync(site.localesDirectory).sort()) {
      if (!file.endsWith(".json")) continue;
      messages[file.slice(0, -".json".length)] = readJsonFile(path.join(site.localesDirectory, file));
    }
  }
  return {
    site: site.site,
    category: site.category,
    display: readJsonFile(site.displayFile),
    messages,
    icons: {
      mark: requiredSvg(path.join(site.brandDirectory, "mark.svg")),
      headline: optionalSvg(path.join(site.brandDirectory, "headline.svg")),
    },
    favicon: requiredSvg(path.join(site.brandDirectory, "icon.svg")),
  };
}
