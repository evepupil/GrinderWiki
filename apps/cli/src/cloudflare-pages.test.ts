import { describe, expect, it } from "vitest";
import { branchUrlOf, deploymentUrlFrom } from "./cloudflare-pages.js";

describe("Cloudflare Pages addresses", () => {
  it("reads this upload's own address from the wrangler output", () => {
    const output = [
      "✨ Success! Uploaded 1440 files (12.34 sec)",
      "🌎 Deploying...",
      "✨ Deployment complete! Take a peek over at https://1a2b3c4d.grinder-wiki.pages.dev",
      "✨ Deployment alias URL: https://preview.grinder-wiki.pages.dev",
    ].join("\n");
    expect(deploymentUrlFrom(output)).toBe("https://1a2b3c4d.grinder-wiki.pages.dev");
    expect(deploymentUrlFrom("Uploaded 0 files")).toBeUndefined();
  });

  it("names each branch's fixed address after the project's own subdomain", () => {
    expect(branchUrlOf("https://1a2b3c4d.grinder-wiki.pages.dev", "main")).toBe("https://grinder-wiki.pages.dev");
    expect(branchUrlOf("https://1a2b3c4d.grinder-wiki.pages.dev", "preview")).toBe(
      "https://preview.grinder-wiki.pages.dev",
    );
    // 项目名被别人占了时，Cloudflare 给的子域后面多几个字符。
    expect(branchUrlOf("https://9f8e.stary-2ir.pages.dev", "main")).toBe("https://stary-2ir.pages.dev");
  });
});
