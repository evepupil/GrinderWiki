import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { GhCommandResult, GhRunner } from "../github-release.js";
import { readDatasetReleaseState } from "../release-state.js";
import { loadSiteContext, type SiteContext } from "../site-config.js";
import { findProjectRoot } from "../site-config.js";
import { runReleaseData } from "./release-data.js";

let projectRoot = "";

function writeFile(relativePath: string, content: string): void {
  const fullPath = path.join(projectRoot, ...relativePath.split("/"));
  mkdirSync(path.dirname(fullPath), { recursive: true });
  writeFileSync(fullPath, content, "utf8");
}

function createTestProject(githubRepo?: string): SiteContext {
  const realRoot = findProjectRoot();
  projectRoot = mkdtempSync(path.join(tmpdir(), "wiki-release-data-"));
  const siteJson = JSON.parse(readFileSync(path.join(realRoot, "sites", "example", "site.json"), "utf8")) as Record<
    string,
    unknown
  >;
  if (githubRepo !== undefined) siteJson["githubRepo"] = githubRepo;
  writeFile("sites/example/site.json", JSON.stringify(siteJson));
  writeFile(
    "sites/example/category.json",
    readFileSync(path.join(realRoot, "sites", "example", "category.json"), "utf8"),
  );
  return loadSiteContext("example", projectRoot);
}

function seedOutFiles(siteId = "example", productCount = 2): void {
  const products = Array.from({ length: productCount }, (_, index) => ({
    slug: `knife-${String(index + 1)}`,
    brand: index === 0 ? "Alpha" : "Beta",
  }));
  writeFile(
    `apps/site/out/data/${siteId}.csv`,
    `\uFEFFslug,name\n${products.map((p) => `${p.slug},${p.slug}`).join("\n")}\n`,
  );
  writeFile(`apps/site/out/data/${siteId}-sources.csv`, "\uFEFFslug,parameter,source\nknife-1,weight,1\n");
  writeFile(
    `apps/site/out/data/${siteId}.json`,
    JSON.stringify({
      formatVersion: 1,
      site: "Knife Index",
      url: "https://example.com/",
      updated: "2026-12-01",
      count: products.length,
      parameters: [],
      products,
    }),
  );
  writeFile("apps/site/out/llms.txt", "# Knife Index\n\n> Summary\n");
  writeFile("apps/site/out/llms-full.txt", "# Knife Index\n\n## Knife 1\n");
}

function mockGh(existingTags: readonly string[] = []): {
  readonly gh: GhRunner;
  readonly calls: (readonly string[])[];
} {
  const calls: (readonly string[])[] = [];
  const gh: GhRunner = (args) => {
    calls.push(args);
    if (args[0] === "auth" && args[1] === "status") {
      return Promise.resolve({ ok: true, status: 0, stdout: "Logged in", stderr: "" });
    }
    if (args[0] === "release" && args[1] === "list") {
      return Promise.resolve({
        ok: true,
        status: 0,
        stdout: JSON.stringify(existingTags.map((tagName) => ({ tagName }))),
        stderr: "",
      });
    }
    if (args[0] === "release" && args[1] === "create") {
      const tag = args[2] ?? "";
      return Promise.resolve({
        ok: true,
        status: 0,
        stdout: `https://github.com/evepupil/knife-data/releases/tag/${tag}\n`,
        stderr: "",
      });
    }
    return Promise.resolve<GhCommandResult>({ ok: false, status: 1, stdout: "", stderr: "unexpected command" });
  };
  return { gh, calls };
}

beforeEach(() => {
  projectRoot = "";
});

afterEach(() => {
  if (projectRoot !== "") rmSync(projectRoot, { recursive: true, force: true });
});

describe("runReleaseData", () => {
  const fixedNow = () => new Date(2026, 11, 8, 12, 0, 0);

  it("requires githubRepo in site.json when invoked directly", async () => {
    const site = createTestProject();
    seedOutFiles();
    const { gh } = mockGh();
    await expect(
      runReleaseData(site, { dryRun: false, tag: undefined, force: false }, () => undefined, { gh, now: fixedNow }),
    ).rejects.toThrow(/githubRepo/);
  });

  it("previews the release plan in dry-run without writing state or creating a release", async () => {
    const site = createTestProject("evepupil/knife-data");
    seedOutFiles();
    const { gh, calls } = mockGh(["data-2026.12.08"]);
    const lines: string[] = [];

    const result = await runReleaseData(
      site,
      { dryRun: true, tag: undefined, force: false },
      (line) => lines.push(line),
      { gh, now: fixedNow },
    );

    expect(result.status).toBe("dry-run");
    if (result.status !== "dry-run") throw new Error("expected dry-run");
    expect(result.tag).toBe("data-2026.12.08-2");
    expect(result.wouldSkip).toBe(false);
    expect(result.assetNames).toContain("example-dataset.zip");
    expect(result.assetNames).toContain("SHA256SUMS.txt");
    expect(calls.some((args) => args[1] === "create")).toBe(false);
    expect(readDatasetReleaseState(site)).toBeNull();
    expect(lines.join("\n")).toContain("2 products across 2 brands");
  });

  it("still completes dry-run locally when gh is unavailable", async () => {
    const site = createTestProject("evepupil/knife-data");
    seedOutFiles();
    const offlineGh: GhRunner = () =>
      Promise.resolve({ ok: false, status: null, stdout: "", stderr: "ENOENT", errorCode: "ENOENT" });

    const result = await runReleaseData(site, { dryRun: true, tag: undefined, force: false }, () => undefined, {
      gh: offlineGh,
      now: fixedNow,
    });
    expect(result.status).toBe("dry-run");
    if (result.status !== "dry-run") throw new Error("expected dry-run");
    expect(result.tag).toBe("data-2026.12.08");
    expect(result.notes.join("\n")).toContain("预演未查询远端已有标签");
  });

  it("publishes assets, records fingerprint state, skips unchanged runs, and cleans up staging", async () => {
    const site = createTestProject("evepupil/knife-data");
    seedOutFiles();
    const { gh, calls } = mockGh();

    const first = await runReleaseData(site, { dryRun: false, tag: undefined, force: false }, () => undefined, {
      gh,
      now: fixedNow,
    });
    expect(first).toMatchObject({
      status: "published",
      tag: "data-2026.12.08",
      url: "https://github.com/evepupil/knife-data/releases/tag/data-2026.12.08",
      productCount: 2,
      brandCount: 2,
    });
    expect(existsSync(path.join(projectRoot, "artifacts", "deploy", "example", "dataset-staging"))).toBe(false);
    expect(readDatasetReleaseState(site)?.contentHash).toBe(first.contentHash);

    const createCall = calls.find((args) => args[1] === "create");
    expect(createCall).toBeDefined();
    expect(createCall).toContain("--repo");
    expect(createCall).toContain("evepupil/knife-data");

    // 数据没变且没传 --force：直接跳过，不再调 gh。
    const callsBeforeSkip = calls.length;
    const skipped = await runReleaseData(site, { dryRun: false, tag: undefined, force: false }, () => undefined, {
      gh,
      now: fixedNow,
    });
    expect(skipped.status).toBe("skipped");
    expect(calls.length).toBe(callsBeforeSkip);

    // 传入 --force 后，即使数据没变也会发布新序号标签。
    const mockNext = mockGh(["data-2026.12.08"]);
    const forced = await runReleaseData(site, { dryRun: false, tag: undefined, force: true }, () => undefined, {
      gh: mockNext.gh,
      now: fixedNow,
    });
    expect(forced).toMatchObject({ status: "published", tag: "data-2026.12.08-2" });
  });

  it("publishes again when dataset files change or when githubRepo changes", async () => {
    const site = createTestProject("evepupil/knife-data");
    seedOutFiles("example", 2);
    const firstMock = mockGh();
    await runReleaseData(site, { dryRun: false, tag: undefined, force: false }, () => undefined, {
      gh: firstMock.gh,
      now: fixedNow,
    });

    // 产品数变了，指纹跟着变，应当再次发版。
    seedOutFiles("example", 3);
    const secondMock = mockGh(["data-2026.12.08"]);
    const second = await runReleaseData(site, { dryRun: false, tag: undefined, force: false }, () => undefined, {
      gh: secondMock.gh,
      now: fixedNow,
    });
    expect(second).toMatchObject({ status: "published", tag: "data-2026.12.08-2", productCount: 3 });

    // 仓库名改了，即使数据集内容没变也应当发到新仓库。
    const movedSite = { ...site, site: { ...site.site, githubRepo: "evepupil/new-repo" } };
    const thirdMock = mockGh();
    const third = await runReleaseData(movedSite, { dryRun: false, tag: undefined, force: false }, () => undefined, {
      gh: thirdMock.gh,
      now: fixedNow,
    });
    expect(third).toMatchObject({ status: "published", tag: "data-2026.12.08" });
  });

  it("supports a manual tag and rejects duplicate manual tags", async () => {
    const site = createTestProject("evepupil/knife-data");
    seedOutFiles();
    const firstMock = mockGh(["data-2026.12.08"]);
    const published = await runReleaseData(site, { dryRun: false, tag: "v2.0.0", force: false }, () => undefined, {
      gh: firstMock.gh,
      now: fixedNow,
    });
    expect(published).toMatchObject({ status: "published", tag: "v2.0.0" });

    const secondMock = mockGh(["v2.0.0"]);
    await expect(
      runReleaseData(site, { dryRun: false, tag: "v2.0.0", force: true }, () => undefined, {
        gh: secondMock.gh,
        now: fixedNow,
      }),
    ).rejects.toThrow(/v2\.0\.0.*已存在/);
  });

  it("cleans up staging files and leaves state untouched if gh upload fails", async () => {
    const site = createTestProject("evepupil/knife-data");
    seedOutFiles();
    const failingGh: GhRunner = (args) => {
      if (args[0] === "auth") return Promise.resolve({ ok: true, status: 0, stdout: "", stderr: "" });
      if (args[1] === "list") return Promise.resolve({ ok: true, status: 0, stdout: "[]", stderr: "" });
      return Promise.resolve({
        ok: false,
        status: 1,
        stdout: "",
        stderr: "error connecting to api.github.com: timeout",
      });
    };

    await expect(
      runReleaseData(site, { dryRun: false, tag: undefined, force: false }, () => undefined, {
        gh: failingGh,
        now: fixedNow,
      }),
    ).rejects.toThrow(/连接 GitHub 失败/);

    expect(existsSync(path.join(projectRoot, "artifacts", "deploy", "example", "dataset-staging"))).toBe(false);
    expect(readDatasetReleaseState(site)).toBeNull();
  });
});
