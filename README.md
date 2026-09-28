# Wiki Forge

产品参数库网站模板，首个站点是磨豆机。需求、技术、架构和前端设计都在 [docs/](docs/)。

## 本机运行

使用 Windows 上的 Node.js 24 和 pnpm 10：

```powershell
pnpm install --frozen-lockfile
pnpm data:legacy                 # 从本机旧主库导出样板数据和产品图，需要 sites/grinders/catalog.sqlite
pnpm check                       # 格式、代码规范、类型检查、单元测试、构建
node scripts/screenshot.mjs      # 用本机 Edge 截各场景画面，存到 artifacts/screens/
```

构建结果是纯静态网站，在 `apps/site/out/`。样板数据和产品图不进 Git，换机器时重新导出。
