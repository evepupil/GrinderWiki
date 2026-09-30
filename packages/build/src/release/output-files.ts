import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

// 读构建产物目录（apps/site/out）：每个文件的网站路径和大小，网页再带上正文，交给发布前的体检。

export interface OutputFile {
  /** 相对产物目录的路径，用正斜杠，例如 specs/1zpresso-j/index.html。 */
  readonly path: string;
  readonly bytes: number;
}

export interface OutputPage {
  readonly path: string;
  readonly html: string;
}

export function listOutputFiles(outDirectory: string): OutputFile[] {
  const files: OutputFile[] = [];
  const walk = (directory: string, prefix: string) => {
    for (const name of readdirSync(directory).sort()) {
      const full = path.join(directory, name);
      const relative = prefix === "" ? name : `${prefix}/${name}`;
      const stat = statSync(full);
      if (stat.isDirectory()) walk(full, relative);
      else files.push({ path: relative, bytes: stat.size });
    }
  };
  walk(outDirectory, "");
  return files;
}

export function readOutputPages(outDirectory: string, files: readonly OutputFile[]): OutputPage[] {
  return files
    .filter((file) => file.path.endsWith(".html"))
    .map((file) => ({ path: file.path, html: readFileSync(path.join(outDirectory, file.path), "utf8") }));
}

/** 产物里的一个文本文件（例如 sitemap.xml）；没有时为 undefined。 */
export function readOutputText(outDirectory: string, file: string): string | undefined {
  const full = path.join(outDirectory, ...file.split("/"));
  return existsSync(full) ? readFileSync(full, "utf8") : undefined;
}
