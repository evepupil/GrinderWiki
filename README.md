# Wiki Forge

产品参数库网站的模板：一套网站代码加收数据工具，每个品类开一个站。站自己的东西（参数、网站怎么展示、各语言文字、站标、数据）放在 `sites/<站点>/`，自带一个样例站 `sites/example/`（厨刀）。需求、技术、架构和前端设计都在 [docs/](docs/)。

## 本机运行

使用 Windows 上的 Node.js 24 和 pnpm 10：

```powershell
pnpm install --frozen-lockfile
pnpm check                          # 格式、代码规范、类型检查、单元测试、构建
pnpm --filter @wiki-forge/site dev  # 本机预览
node scripts/screenshot.mjs         # 用本机 Edge 截各场景画面，存到 artifacts/screens/
```

网站读的数据由导出命令生成，不进 Git。一个站都没导出过时，dev 和 build 先用样例站的示例资料建库并导出一份；换成自己的站：

```powershell
pnpm wiki export --site <站点>      # 从 sites/<站点>/catalog.sqlite 导出网站数据和产品图
```

构建结果是纯静态网站，在 `apps/site/out/`。

## 开一个新站

1. 照着 `sites/example/` 建 `sites/<站点>/`：`site.json`（站名、主色、开哪几种语言）、`category.json`（参数）、`display.json`（网站怎么展示）、`locales/`（各语言文字）、`brand/`（站标），可选 `screens.mjs`（这个站自己的截图场景）。
2. 收数据按 `.claude/skills/wiki-collect/` 里的 skill 走：主会话派 fleet 苦工收资料，再用命令检查、入库：

   ```powershell
   pnpm wiki check  --site <站点> --dir sites/<站点>/inbox   # 只检查，不写主库
   pnpm wiki ingest --site <站点> --dir sites/<站点>/inbox   # 检查后写进主库
   pnpm wiki backup --site <站点>                            # 备份主库
   pnpm wiki status --site <站点>                            # 按品牌看主库现状
   ```

3. 翻译：模板界面文字在 `apps/site/src/locales/`（德语、法语、西班牙语、日语、简体中文已译好，各站共用），站点文字放 `sites/<站点>/locales/`。翻译、补译、复核按 `.claude/skills/wiki-translate/` 里的 skill 走：

   ```powershell
   pnpm wiki translate gaps     --site <站点> --locale all        # 各语言还缺哪些译文（句子、过期的句子、数据原话、国家写法）
   pnpm wiki translate dispatch --site <站点> --locale all        # 缺的和过期的拆成三路，派苦工翻（all：站点开了的每种外语各派一遍）
   pnpm wiki translate watch    --site <站点>                     # 等交稿，检查通过才并进译文文件
   pnpm wiki translate review   --site <站点> --locale zh         # 换一家模型复核，意见再发回原来的苦工改
   ```

   外语还没上线时译文不跟着数据批次补，放出某种外语前一次补齐；`pnpm wiki export` 最后会列出各语言的译文欠账，已上线的语言有欠账时 `pnpm wiki deploy` 会停下。

4. 发布网站与数据集：

   ```powershell
   pnpm wiki deploy --site <站点> [--preview] [--dry-run] [--skip-data-release]     # 发布网站；正式发版抽查通过后自动打包数据集到 GitHub Release（需在 site.json 配 githubRepo）
   pnpm wiki release-data --site <站点> [--dry-run] [--tag <标签>] [--force]          # 单独打包发布构建产物里的数据与 AI 索引到 GitHub Release
   ```

## 站点仓库怎么跟模板同步

每个站一个仓库（例如磨豆机站、onaho 站各自建独立仓库），把本模板（wiki-forge）加成远程 `template`，模板有更新时 `git pull template main` 合并。站点仓库只改 `sites/<站点>/` 下的东西，站点自己的路线图、数据进度和进度流水写在 `sites/<站点>/docs/`；通用的代码和文档在模板里改，改完再合并过去，两边不会冲突。
