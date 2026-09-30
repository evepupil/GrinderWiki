// Next.js 16 在 Windows 上静态导出时，嵌套页面的预取片段文件会被写成目录，
// 例如 rankings/__next.rankings/__PAGE__.txt；浏览器实际请求的是
// rankings/__next.rankings.__PAGE__.txt（片段路径里的分隔符全换成点号）。
// 原因是片段路径有一部分用系统分隔符拼接，Windows 的反斜杠没被换成点号。
// 这里在构建后把这些目录摊平成浏览器要的文件名；Linux 上构建不会产生这种目录，脚本什么也不做。
// 用法：node scripts/fix-export-segments.mjs <导出目录>
import { readdirSync, renameSync, rmSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

const outDir = process.argv[2] ?? "out";

function filesUnder(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? filesUnder(path) : [path];
  });
}

let fixed = 0;
function walk(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (!statSync(path).isDirectory()) continue;
    if (name.startsWith("__next.")) {
      for (const file of filesUnder(path)) {
        const flat = `${name}.${relative(path, file).split(sep).join(".")}`;
        renameSync(file, join(dir, flat));
        fixed += 1;
      }
      rmSync(path, { recursive: true, force: true });
    } else {
      walk(path);
    }
  }
}

walk(outDir);
console.log(`fix-export-segments: ${fixed} segment files flattened`);
