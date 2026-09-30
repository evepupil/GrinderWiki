// 网站构建和本机预览前的准备：网站读的数据（apps/site/src/data）是导出命令生成的，不进仓库。
// 刚拿到仓库、还没导出过任何站时，先用样例站 example 的示例资料建库并导出一份，网站就能直接跑起来。
// 已经导出过（不管是哪个站）就什么也不做；换成自己的站：pnpm wiki export --site <站点>。
// 用法：node scripts/ensure-site-data.mjs（apps/site 的 dev、build 会先调用它）
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dataFiles = ["site.json", "catalog.json"].map((file) => join(root, "apps", "site", "src", "data", file));

if (!dataFiles.every((file) => existsSync(file))) {
  console.log("网站还没有数据，先用样例站 example 的示例资料生成一份（换成自己的站：pnpm wiki export --site <站点>）");
  // Windows 上 pnpm 是 .cmd，要经过命令行解释器启动；命令是写死的，没有外部输入。
  for (const command of [
    "pnpm --silent wiki ingest --site example --dir sites/example/sample",
    "pnpm --silent wiki export --site example",
  ]) {
    const result = spawnSync(command, { cwd: root, stdio: "inherit", shell: true });
    if (result.status !== 0) process.exit(result.status ?? 1);
  }
}
