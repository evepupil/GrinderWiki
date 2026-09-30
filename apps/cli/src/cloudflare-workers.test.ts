import { describe, expect, it } from "vitest";
import { deployedUrlFrom, previewUrlsFrom, workerConfig } from "./cloudflare-workers.js";
import { isCloudflareNameserver } from "./domain.js";

describe("Cloudflare Workers", () => {
  it("only serves the static files, with 404 pages, trailing slashes and the temporary addresses on", () => {
    const config = workerConfig({ name: "grinder-wiki", outDirectory: "C:/site/out", customDomain: null }) as Record<
      string,
      unknown
    >;
    expect(config).toMatchObject({
      name: "grinder-wiki",
      assets: { directory: "C:/site/out", not_found_handling: "404-page", html_handling: "auto-trailing-slash" },
      workers_dev: true,
      preview_urls: true,
    });
    expect(config).not.toHaveProperty("main");
    expect(config).not.toHaveProperty("routes");
  });

  it("binds the official domain once it is on Cloudflare", () => {
    const config = workerConfig({ name: "grinder-wiki", outDirectory: "out", customDomain: "example.com" });
    expect(config).toMatchObject({ routes: [{ pattern: "example.com", custom_domain: true }] });
  });

  it("reads the temporary address from the deploy output", () => {
    const output = [
      "Total Upload: 0.34 KiB / gzip: 0.23 KiB",
      "Uploaded grinder-wiki (12.40 sec)",
      "Deployed grinder-wiki triggers (1.20 sec)",
      "  https://grinder-wiki.yeton.workers.dev",
      "  example.com (custom domain)",
      "Current Version ID: 0f1e2d3c-aaaa-bbbb-cccc-1234567890ab",
    ].join("\n");
    expect(deployedUrlFrom(output)).toBe("https://grinder-wiki.yeton.workers.dev");
    expect(deployedUrlFrom("No targets deployed for grinder-wiki")).toBeUndefined();
  });

  it("reads the version and alias addresses from a preview upload", () => {
    const output = [
      "Worker Version ID: 0f1e2d3c-aaaa-bbbb-cccc-1234567890ab",
      "Version Preview URL: https://0f1e2d3c-grinder-wiki.yeton.workers.dev",
      "Version Preview Alias URL: https://preview-grinder-wiki.yeton.workers.dev",
    ].join("\n");
    expect(previewUrlsFrom(output)).toEqual({
      version: "https://0f1e2d3c-grinder-wiki.yeton.workers.dev",
      alias: "https://preview-grinder-wiki.yeton.workers.dev",
    });
    expect(previewUrlsFrom("nothing")).toEqual({});
  });

  it("recognises Cloudflare's name servers", () => {
    expect(isCloudflareNameserver("ada.ns.cloudflare.com")).toBe(true);
    expect(isCloudflareNameserver("BOB.NS.CLOUDFLARE.COM.")).toBe(true);
    expect(isCloudflareNameserver("ns51.domaincontrol.com")).toBe(false);
  });
});
