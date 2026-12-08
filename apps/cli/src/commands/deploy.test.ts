import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { indexNowKey, indexNowKeyPath, MISSING_PATH } from "@wiki-forge/build";
import { findProjectRoot, loadSiteContext } from "../site-config.js";
import { argAfter, exampleProject, fakeRunner, type ExtraLocale } from "../translate/test-support.js";
import { checkTranslations, runDeploy, type DeployDeps, type DeployOptions } from "./deploy.js";

const OPTIONS: DeployOptions = { preview: false, dryRun: false, allowUntranslated: false };

const part = (missing: number) => ({
  file: "x.json",
  exists: true,
  problems: [],
  missingPaths: Array.from({ length: missing }, (_, index) => ["a", String(index)]),
  stalePaths: [],
});

/** 站点开了的每种外语：体检报 de 还差 missing 句，别的语言都翻全了。 */
function release(locales: readonly ExtraLocale[], missing: number) {
  const context = loadSiteContext("example", exampleProject(locales));
  const { run, calls } = fakeRunner((call) => {
    const json = argAfter(call.args, "--json");
    if (json === undefined) return { ok: false, output: "没给 --json" };
    const report = locales.map((locale) => ({
      locale: locale.code,
      tag: locale.tag,
      ui: part(locale.code === "de" ? missing : 0),
      site: part(0),
      values: { total: 3, missing: [] },
      countries: { missing: [], codes: [] },
      dataNote: null,
    }));
    writeFileSync(json, JSON.stringify({ site: "example", locales: report }));
    return { ok: true, output: "" };
  });
  const lines: string[] = [];
  const check = (options: DeployOptions = OPTIONS): void => {
    checkTranslations(
      context,
      options,
      (line) => {
        lines.push(line);
      },
      run,
    );
  };
  return { check, lines, calls };
}

const DE: ExtraLocale = { code: "de", tag: "de-DE", label: "Deutsch" };
const JA_LATER: ExtraLocale = { code: "ja", tag: "ja-JP", label: "日本語", published: false };

describe("checkTranslations before a release", () => {
  it("does not even run the check while no foreign language is live", () => {
    const { check, calls } = release([{ ...DE, published: false }, JA_LATER], 12);
    expect(check).not.toThrow();
    expect(calls).toEqual([]);
  });

  it("stops a release when a live language still owes translations, and says how to go on", () => {
    const { check } = release([DE, JA_LATER], 12);
    expect(check).toThrow(/没有发布[\s\S]*德语：还没翻 12 句[\s\S]*--allow-untranslated/);
  });

  it("lets the release go on with the override, listing what is owed", () => {
    const { check, lines } = release([DE, JA_LATER], 12);
    expect(() => {
      check({ ...OPTIONS, allowUntranslated: true });
    }).not.toThrow();
    expect(lines.join("\n")).toContain("带着译文欠账发布");
    expect(lines.join("\n")).toContain("德语：还没翻 12 句");
  });

  it("is silent when every live language is fully translated, even if one that is not live yet owes", () => {
    const { check, lines } = release([DE, JA_LATER], 0);
    expect(check).not.toThrow();
    expect(lines).toEqual([]);
  });

  it("stops when the check itself produced nothing, instead of assuming there is no debt", () => {
    const context = loadSiteContext("example", exampleProject([DE]));
    const { run } = fakeRunner(() => ({ ok: false, output: "tsx 崩了" }));
    expect(() => {
      checkTranslations(context, OPTIONS, () => undefined, run);
    }).toThrow("翻译体检没有跑出结果");
  });
});

describe("runDeploy dataset release integration", () => {
  const roots: string[] = [];

  afterEach(() => {
    while (roots.length > 0) {
      const dir = roots.pop();
      if (dir !== undefined) rmSync(dir, { recursive: true, force: true });
    }
  });

  function setupSite(overrides: { workerName?: string; githubRepo?: string } = {}) {
    const realRoot = findProjectRoot();
    const root = mkdtempSync(path.join(tmpdir(), "wiki-deploy-test-"));
    roots.push(root);
    mkdirSync(path.join(root, "sites", "example"), { recursive: true });
    const site = JSON.parse(readFileSync(path.join(realRoot, "sites", "example", "site.json"), "utf8")) as Record<
      string,
      unknown
    >;
    site["workerName"] = overrides.workerName ?? "example-wiki";
    if (overrides.githubRepo !== undefined) site["githubRepo"] = overrides.githubRepo;
    writeFileSync(path.join(root, "sites", "example", "site.json"), JSON.stringify(site));
    writeFileSync(
      path.join(root, "sites", "example", "category.json"),
      readFileSync(path.join(realRoot, "sites", "example", "category.json"), "utf8"),
    );
    return loadSiteContext("example", root);
  }

  function writeValidOut(outDir: string, origin: string): void {
    const write = (rel: string, content: string) => {
      const target = path.join(outDir, ...rel.split("/"));
      mkdirSync(path.dirname(target), { recursive: true });
      writeFileSync(target, content, "utf8");
    };
    const page = (title: string, urlPath: string) =>
      `<!DOCTYPE html><html lang="en"><head><title>${title}</title><meta name="description" content="Desc ${title}"/><link rel="canonical" href="${origin}${urlPath}"/><meta property="og:image" content="${origin}/share/site.png"/></head><body>ok</body></html>`;
    write("index.html", page("Home", "/"));
    write("404.html", page("404", "/404.html"));
    write("_headers", "/*\n");
    write("robots.txt", "User-agent: *\nAllow: /\n");
    write("llms.txt", "# Knife Index\n");
    write("llms-full.txt", "# Knife Index\n");
    write("share/site.png", "png");
    write("sitemap.xml", `<urlset><url><loc>${origin}/</loc></url></urlset>`);
    write("data/example.csv", "\uFEFFslug\na\n");
    write("data/example-sources.csv", "\uFEFFslug\na\n");
    write("data/example.json", JSON.stringify({ site: "Knife Index", products: [{ slug: "a", brand: "Alpha" }] }));
  }

  function baseDeps(
    siteOutDirectory: string,
    origin: string,
    overrides: Partial<DeployDeps> = {},
  ): { deps: DeployDeps; releaseCalls: number } {
    const keyPath = indexNowKeyPath(origin);
    const state = { releaseCalls: 0 };
    const deps: DeployDeps = {
      exportSite: () =>
        Promise.resolve({ exported: 1, skipped: [], hiddenImages: 0, imageProblems: [], sourceAges: [] }),
      checkTranslations: () => undefined,
      buildRelease: () => {
        writeValidOut(siteOutDirectory, origin);
      },
      domainOnCloudflare: () => Promise.resolve(false),
      writeWorkerConfig: () => undefined,
      deployWorker: () =>
        Promise.resolve({
          checkUrl: "https://example-wiki.test.workers.dev",
          stableUrl: "https://example-wiki.test.workers.dev",
        }),
      uploadPreviewVersion: () =>
        Promise.resolve({
          checkUrl: "https://preview-example-wiki.test.workers.dev",
          stableUrl: "https://preview-example-wiki.test.workers.dev",
        }),
      originIsLive: () => Promise.resolve(false),
      smokeWait: () => Promise.resolve(),
      fetcher: (url) => {
        if (url.endsWith(MISSING_PATH)) {
          return Promise.resolve({ status: 404, headers: { get: () => null } });
        }
        const isPage = url.endsWith("/");
        const headers = new Map<string, string>();
        if (isPage) headers.set("content-type", "text/html; charset=utf-8");
        if (url.includes(".workers.dev")) headers.set("x-robots-tag", "noindex");
        if (url.endsWith(keyPath)) {
          return Promise.resolve({
            status: 200,
            headers: { get: (name) => headers.get(name.toLowerCase()) ?? indexNowKey(origin) },
          });
        }
        return Promise.resolve({ status: 200, headers: { get: (name) => headers.get(name.toLowerCase()) ?? null } });
      },
      postIndexNow: () => Promise.resolve({ status: 200 }),
      releaseData: () => {
        state.releaseCalls += 1;
        return Promise.resolve({
          status: "published",
          tag: "data-2026.12.08",
          url: "https://github.com/evepupil/wiki/releases/tag/data-2026.12.08",
          contentHash: "abc123",
          productCount: 1,
          brandCount: 1,
        });
      },
      ...overrides,
    };
    return {
      deps,
      get releaseCalls() {
        return state.releaseCalls;
      },
    };
  }

  it("does nothing extra when githubRepo is not configured", async () => {
    const site = setupSite();
    let called = 0;
    const { deps } = baseDeps(site.siteOutDirectory, site.site.origin ?? "", {
      releaseData: () => {
        called += 1;
        throw new Error("should not be called");
      },
    });
    const result = await runDeploy(site, OPTIONS, () => undefined, deps);
    expect(called).toBe(0);
    expect(result.datasetRelease).toBeNull();
  });

  it("skips dataset release in preview, dry-run, skip-data-release, or when smoke fails", async () => {
    const site = setupSite({ githubRepo: "evepupil/wiki" });
    let called = 0;
    const countRelease: DeployDeps["releaseData"] = () => {
      called += 1;
      throw new Error("should not run");
    };

    const preview = await runDeploy(
      site,
      { ...OPTIONS, preview: true },
      () => undefined,
      baseDeps(site.siteOutDirectory, site.site.origin ?? "", { releaseData: countRelease }).deps,
    );
    expect(preview.datasetRelease).toBeNull();

    const dryRun = await runDeploy(
      site,
      { ...OPTIONS, dryRun: true },
      () => undefined,
      baseDeps(site.siteOutDirectory, site.site.origin ?? "", { releaseData: countRelease }).deps,
    );
    expect(dryRun.datasetRelease).toBeNull();

    const skipped = await runDeploy(
      site,
      { ...OPTIONS, skipDataRelease: true },
      () => undefined,
      baseDeps(site.siteOutDirectory, site.site.origin ?? "", { releaseData: countRelease }).deps,
    );
    expect(skipped.datasetRelease).toBeNull();
    expect(skipped.notes).toContain("已跳过数据集发布（--skip-data-release）");

    const smokeFailed = await runDeploy(
      site,
      OPTIONS,
      () => undefined,
      baseDeps(site.siteOutDirectory, site.site.origin ?? "", {
        fetcher: () => Promise.resolve({ status: 500, headers: { get: () => null } }),
        releaseData: countRelease,
      }).deps,
    );
    expect(smokeFailed.datasetRelease).toBeNull();
    expect(smokeFailed.notes.join("\n")).toContain("线上抽查没通过");
    expect(called).toBe(0);
  });

  it("triggers dataset release after a live deploy passes smoke checks, and surfaces gh failures clearly", async () => {
    const site = setupSite({ githubRepo: "evepupil/wiki" });
    const okDeps = baseDeps(site.siteOutDirectory, site.site.origin ?? "");
    const published = await runDeploy(site, OPTIONS, () => undefined, okDeps.deps);
    expect(published.datasetRelease).toMatchObject({
      status: "published",
      ok: true,
      tag: "data-2026.12.08",
    });

    const failing = await runDeploy(
      site,
      OPTIONS,
      () => undefined,
      baseDeps(site.siteOutDirectory, site.site.origin ?? "", {
        releaseData: () => Promise.reject(new Error("还没登录 GitHub CLI：请先运行 gh auth login")),
      }).deps,
    );
    expect(failing.deploymentUrl).toBe("https://example-wiki.test.workers.dev");
    expect(failing.smoke.every((check) => check.ok)).toBe(true);
    expect(failing.datasetRelease).toMatchObject({
      status: "failed",
      ok: false,
    });
    expect(failing.datasetRelease?.detail).toContain("gh auth login");
    expect(failing.datasetRelease?.detail).toContain("pnpm wiki release-data --site example");
  });
});
