# 磨豆机站（Grinder Wiki）

wiki-forge 仓库里只有 `sites/grinders/` 是磨豆机站自己的，其余都从模板仓库 wiki-tpl 合并过来（远程名 `template`，`git pull template main`）。通用的代码和文档在模板里改，改完再合并过来。

- 路线图：[docs/roadmap.md](docs/roadmap.md)（M2 收数据、M8 上线）；数据进度：[docs/数据进度.md](docs/数据进度.md)；进度流水写在 `docs/进度/`。
- 收集说明：[收集说明.md](收集说明.md)。
- 主库 `catalog.sqlite`、苦工交来的资料 `inbox/` 只留本机，备份在仓库根目录的 `backups/grinders/`。
- 开了六种语言：英语（默认）、德语、法语、西班牙语、日语、简体中文；上线先只放英语，其他五种在 `site.json` 写着 `"published": false`。
- 翻译说明（站点背景、各语言固定译法的术语表）：[translation-notes.json](translation-notes.json)；翻译、补译、复核用 `pnpm wiki translate`（做法见 `.claude/skills/wiki-translate/SKILL.md`）。
- 译文和收数据怎么分工：收数据这边管产品数据、参数定义（`category.json`）、英语文字（`locales/en.json`）和导出，不手改其他语言的译文文件；外语还没上线时译文不跟着数据批次补，放出某种外语前一次补齐；`pnpm wiki export` 最后会列出各语言的译文欠账，看一眼就行，已上线的语言有欠账时 `pnpm wiki deploy` 会停下。提交只提自己改的文件，不用 `git add -A`。
- 正式域名 https://grinderwiki.com，发到 Cloudflare Worker grinderwiki，临时网址 https://grinderwiki.yeton92479.workers.dev（见 [路线图 M8](docs/roadmap.md#m8)）。

## 常用命令

```powershell
pnpm wiki export --site grinders                              # 导出网站数据和产品图
pnpm wiki deploy --site grinders --dry-run                    # 只导出、构建、体检，不上传
pnpm wiki deploy --site grinders                              # 发布到线上（--preview 发到预览分支）
pnpm wiki check  --site grinders --dir sites/grinders/inbox   # 只检查，不写主库
pnpm wiki ingest --site grinders --dir sites/grinders/inbox   # 检查后写进主库
pnpm wiki backup --site grinders                              # 备份主库
pnpm wiki status --site grinders                              # 按品牌看主库现状
pnpm wiki translate gaps --site grinders --locale all         # 各语言还缺哪些译文（句子、过期的句子、数据原话、国家写法）
pnpm wiki translate dispatch --site grinders --locale all     # 放出外语前一次补齐：缺的和过期的拆成三路派苦工翻
node scripts/screenshot.mjs --locale zh                       # 截中文版的画面（语言代码换成 de、ja 等）
```
