import { readdirSync, statSync } from "node:fs";
import path from "node:path";

// 找出这次要处理的资料文件：--file 直接给的，加上 --dir 目录里（含子目录）全部 .json 文件。
// 苦工存档的原网页放在 evidence 目录里，不当资料文件处理。

const SKIPPED_DIRECTORIES = new Set(["evidence", "images", "node_modules"]);

function jsonFilesUnder(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true })
    .sort((a, b) => a.name.localeCompare(b.name))
    .flatMap((entry) => {
      const fullPath = path.join(directory, entry.name);
      if (entry.isDirectory()) return SKIPPED_DIRECTORIES.has(entry.name) ? [] : jsonFilesUnder(fullPath);
      return entry.isFile() && entry.name.endsWith(".json") ? [fullPath] : [];
    });
}

export function collectInputFiles(files: readonly string[], directories: readonly string[]): string[] {
  const found = [
    ...files.map((file) => path.resolve(file)),
    ...directories.flatMap((directory) => {
      const resolved = path.resolve(directory);
      if (!statSync(resolved, { throwIfNoEntry: false })?.isDirectory()) throw new Error(`目录不存在：${resolved}`);
      return jsonFilesUnder(resolved);
    }),
  ];
  const unique = [...new Set(found)];
  if (unique.length === 0) throw new Error("没有找到资料文件：用 --file 给文件，或用 --dir 给目录");
  return unique;
}
