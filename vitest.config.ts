import { defineConfig } from "vitest/config";

// 本机命令、共用包和 skill 小工具的单元测试；网站的测试由 apps/site 自己的配置跑。
export default defineConfig({
  test: {
    include: ["packages/*/src/**/*.test.ts", "apps/cli/src/**/*.test.ts", ".claude/skills/*/tools/**/*.test.mjs"],
    exclude: ["**/node_modules/**"],
    environment: "node",
  },
});
