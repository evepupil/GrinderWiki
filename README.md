# Wiki Forge

产品参数库网站模板，首个站点是磨豆机。需求、技术、架构和前端设计都在 [docs/](docs/)。

## 本机运行

使用 Windows 上的 Node.js 24 和 pnpm 10：

```powershell
pnpm install --frozen-lockfile
pnpm wiki export --site grinders # 从本机主库导出网站数据和产品图，需要 sites/grinders/catalog.sqlite
pnpm check                       # 格式、代码规范、类型检查、单元测试、构建
node scripts/screenshot.mjs      # 用本机 Edge 截各场景画面，存到 artifacts/screens/
```

构建结果是纯静态网站，在 `apps/site/out/`。样板数据和产品图不进 Git，换机器时重新导出。

## 收数据

收数据按 `.claude/skills/wiki-collect/` 里的 skill 走：主会话派 fleet 苦工收资料，再用命令检查、入库：

```powershell
pnpm wiki check  --site grinders --dir sites/grinders/inbox   # 只检查，不写主库
pnpm wiki ingest --site grinders --dir sites/grinders/inbox   # 检查后写进主库
pnpm wiki backup --site grinders                               # 备份主库
pnpm wiki status --site grinders                               # 按品牌看主库现状
```
