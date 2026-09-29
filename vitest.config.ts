import { defineConfig } from "vitest/config";

// 本机命令和共用包的单元测试；网站的测试由 apps/site 自己的配置跑。
export default defineConfig({
  test: {
    include: ["packages/*/src/**/*.test.ts", "apps/cli/src/**/*.test.ts"],
    exclude: ["**/node_modules/**"],
    environment: "node",
  },
});
