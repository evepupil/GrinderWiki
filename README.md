# Wiki Forge

把有来源的产品参数保存到本机 SQLite，构建静态产品库。浏览器使用 sqlite-wasm-http 按需读取公开数据库，完成搜索、筛选和两到四款比较。

当前样板是英语磨豆机站。真实型号与缺口见 [数据进度](docs/数据进度.md)，开发阶段见 [路线图](docs/roadmap.md)。

## 本机使用

使用 Windows Node.js 24 和 pnpm 10：

```powershell
pnpm install --frozen-lockfile
pnpm check
```

真实资料按 [找数据](docs/找数据.md) 准备，主库和原图不提交到 Git：

```powershell
pnpm wiki ingest --site grinders --file <资料文件.json>
pnpm wiki backup --site grinders
pnpm wiki build --site grinders
```

构建输出位于 `artifacts/grinders/site/`。缺少真实主库时，不会自动用合成产品替代。`pnpm check` 使用独立测试资料构建，不修改真实站点。

开发预览使用已经准备好的真实资料：

```powershell
$env:SITE_PREPARED_ROOT = (Resolve-Path artifacts/grinders/prepared).Path
$env:NODE_OPTIONS = (($env:NODE_OPTIONS + ' --import tsx').Trim())
pnpm --filter @wiki-forge/site dev --host 127.0.0.1 --port 4321
```

重建同一站点前先停止开发进程，释放其打开的只读数据库；构建成功后重新启动预览。

创建独立站点：

```powershell
pnpm wiki init --site <站点标识> --name <站名> --category <品类配置.json>
```

命令拒绝覆盖已有目录。每个站点的配置、主库、产物和 SQLite 备份互相隔离。

## 发布

```powershell
pnpm wiki deploy --site grinders --dry-run
```

预演生成 `artifacts/grinders/release/plan.json` 与 Wrangler 配置，列出公开文件、数据库地址、内容摘要和未满足条件，不执行云端写入。正式域名、联系邮箱、R2 参数及有证据的市场覆盖清单缺失时，保留计划并返回未通过。

复核计划后才使用 `--execute`。它检查资料和代码仍与计划一致，再上传公开数据库、验证真实分段读取和跨域、发布网页、验证页面与动态分享图，最后按已配置授权提交收录。没有授权会明确记录未提交，不把提交等同被收录。

R2 上传凭据只从环境读取：`R2_ACCOUNT_ID`、`R2_ACCESS_KEY_ID`、`R2_SECRET_ACCESS_KEY`；网页发布使用本机 Wrangler 登录或环境凭据。可选收录授权使用 `GOOGLE_ACCESS_TOKEN` / `SEARCH_CONSOLE_SITE_URL`，或 `INDEXNOW_KEY` 及对应证明文件。不要把凭据写进站点 JSON。

普通网页由 Static Assets 提供，比较分享图通过有限只读 Worker 生成；该入口只读取本站已发布的产品 JSON 和图片。详情见 [发布模块](docs/模块设计/多站发布与上线.md)。

## 补充验收

```powershell
pnpm exec tsx tests/e2e/m1-acceptance.ts
pnpm exec tsx tests/e2e/m2-acceptance.ts
pnpm exec tsx tests/e2e/m3-acceptance.ts
pnpm exec tsx tests/e2e/m4-worker.ts
pnpm exec tsx tests/e2e/m4-reuse.ts
pnpm exec tsx tests/query-baseline/m2/run.ts
```

前三项需要已构建真实样板。分享入口和页面验收使用临时本机服务并在结束时关闭；多站验收只使用独立合成品类。截图与报告留在 `artifacts/`，不进入发布目录。
