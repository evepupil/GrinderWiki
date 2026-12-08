import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  buildDatasetPackage,
  buildDatasetReleaseNotes,
  buildDatasetReleaseTitle,
  CHECKSUM_MANIFEST_NAME,
  computeDatasetFingerprint,
  formatByteSize,
  nextDateTag,
  readDatasetSources,
  sha256Hex,
  validateReleaseTag,
  writeDatasetStaging,
} from "./dataset-release.js";

let outDirectory = "";
let stagingDirectory = "";

function writeOut(relativePath: string, content: string): void {
  const fullPath = path.join(outDirectory, ...relativePath.split("/"));
  mkdirSync(path.dirname(fullPath), { recursive: true });
  writeFileSync(fullPath, content, "utf8");
}

function seedExampleOut(siteId = "example", siteName = "Knife Index"): void {
  writeOut(`data/${siteId}.csv`, "\uFEFFslug,name,brand\na-1,Model 1,Alpha\na-2,Model 2,Beta\n");
  writeOut(`data/${siteId}-sources.csv`, "\uFEFFslug,parameter,source\na-1,weight,1\n");
  writeOut(
    `data/${siteId}.json`,
    JSON.stringify({
      formatVersion: 1,
      site: siteName,
      url: "https://example.com/",
      updated: "2026-12-01",
      count: 3,
      parameters: [],
      products: [
        { slug: "a-1", brand: "Alpha" },
        { slug: "a-2", brand: "Beta" },
        { slug: "a-3", brand: "Alpha" },
      ],
    }),
  );
  writeOut("llms.txt", `# ${siteName}\n\n> Summary\n`);
  writeOut("llms-full.txt", `# ${siteName}\n\n## Model 1\n`);
}

beforeEach(() => {
  const root = mkdtempSync(path.join(tmpdir(), "dataset-release-"));
  outDirectory = path.join(root, "out");
  stagingDirectory = path.join(root, "staging");
});

afterEach(() => {
  rmSync(path.dirname(outDirectory), { recursive: true, force: true });
});

describe("dataset reading and packaging", () => {
  it("reads all 5 public dataset and AI files and extracts product and brand statistics", () => {
    seedExampleOut();
    const { files, stats } = readDatasetSources(outDirectory, "example", "Knife Index");
    expect(files.map((file) => file.assetName)).toEqual([
      "example.csv",
      "example-sources.csv",
      "example.json",
      "llms.txt",
      "llms-full.txt",
    ]);
    expect(stats).toEqual({ productCount: 3, brandCount: 2, updated: "2026-12-01" });
  });

  it("rejects missing files or artifacts built for a different site", () => {
    seedExampleOut();
    rmSync(path.join(outDirectory, "llms-full.txt"));
    expect(() => readDatasetSources(outDirectory, "example", "Knife Index")).toThrow(/llms-full\.txt/);

    seedExampleOut("example", "Other Site");
    expect(() => readDatasetSources(outDirectory, "example", "Knife Index")).toThrow(/Other Site/);

    seedExampleOut("example", "Knife Index");
    writeOut("llms.txt", "# Wrong Site\n");
    expect(() => readDatasetSources(outDirectory, "example", "Knife Index")).toThrow(/llms\.txt/);
  });

  it("packages flat files, a deterministic zip archive and a matching SHA256SUMS.txt manifest", () => {
    seedExampleOut();
    const pkgA = buildDatasetPackage(outDirectory, "example", "Knife Index");
    const pkgB = buildDatasetPackage(outDirectory, "example", "Knife Index");
    expect(pkgA.contentHash).toBe(pkgB.contentHash);
    expect(pkgA.assets.map((asset) => asset.name)).toEqual([
      "example-dataset.zip",
      CHECKSUM_MANIFEST_NAME,
      "example.csv",
      "example-sources.csv",
      "example.json",
      "llms.txt",
      "llms-full.txt",
    ]);

    const manifest = pkgA.assets.find((asset) => asset.name === CHECKSUM_MANIFEST_NAME)?.content.toString("utf8") ?? "";
    const lines = manifest.trimEnd().split("\n");
    expect(lines).toHaveLength(6);
    for (const line of lines) {
      const [hash, filename] = line.split("  ");
      const asset = pkgA.assets.find((item) => item.name === filename);
      expect(asset).toBeDefined();
      expect(hash).toBe(asset?.sha256);
    }

    const stagedPaths = writeDatasetStaging(pkgA, stagingDirectory);
    expect(stagedPaths).toHaveLength(7);
    const zipOnDisk = readFileSync(path.join(stagingDirectory, "example-dataset.zip"));
    expect(sha256Hex(zipOnDisk)).toBe(pkgA.assets[0]?.sha256);
  });

  it("changes the content fingerprint when any single source file changes", () => {
    seedExampleOut();
    const first = readDatasetSources(outDirectory, "example", "Knife Index").files;
    const hashA = computeDatasetFingerprint(first);

    writeOut("llms.txt", "# Knife Index\n\n> Updated summary\n");
    const second = readDatasetSources(outDirectory, "example", "Knife Index").files;
    const hashB = computeDatasetFingerprint(second);
    expect(hashA).not.toBe(hashB);
  });
});

describe("tag resolution and release notes", () => {
  const day = new Date(2026, 11, 8, 14, 30, 0);

  it("uses data-YYYY.MM.DD and increments sequence suffix for same-day releases", () => {
    expect(nextDateTag([], day)).toBe("data-2026.12.08");
    expect(nextDateTag(["data-2026.12.07"], day)).toBe("data-2026.12.08");
    expect(nextDateTag(["data-2026.12.08"], day)).toBe("data-2026.12.08-2");
    expect(nextDateTag(["data-2026.12.08", "data-2026.12.08-2"], day)).toBe("data-2026.12.08-3");
    // 中间版本曾被删掉时仍顺延，避免撞回旧编号。
    expect(nextDateTag(["data-2026.12.08", "data-2026.12.08-4"], day)).toBe("data-2026.12.08-5");
  });

  it("validates manual release tags", () => {
    expect(validateReleaseTag("v1.0.0")).toBe("v1.0.0");
    expect(validateReleaseTag("data-2026.12.08")).toBe("data-2026.12.08");
    expect(() => validateReleaseTag("")).toThrow(/不合法/);
    expect(() => validateReleaseTag("v1 0")).toThrow(/不合法/);
    expect(() => validateReleaseTag("a..b")).toThrow(/不合法/);
    expect(() => validateReleaseTag("v1.lock")).toThrow(/不合法/);
  });

  it("formats concise English release title and notes with stats, file table and /data/ link", () => {
    expect(buildDatasetReleaseTitle("Knife Index", "data-2026.12.08")).toBe("Knife Index Dataset (data-2026.12.08)");
    expect(formatByteSize(512)).toBe("512 B");
    expect(formatByteSize(2048)).toBe("2.0 KB");

    const notes = buildDatasetReleaseNotes({
      siteName: "Knife Index",
      origin: "https://example.com/",
      githubRepo: "evepupil/knife-wiki",
      stats: { productCount: 9, brandCount: 3, updated: "2026-12-01" },
      assets: [
        { name: "example-dataset.zip", description: "Archive containing all files", bytes: 4096 },
        { name: "llms.txt", description: "AI index", bytes: 512 },
      ],
    });
    expect(notes).toContain("9 products across 3 brands");
    expect(notes).toContain("Latest source check**: 2026-12-01");
    expect(notes).toContain("https://example.com/data/");
    expect(notes).toContain("https://github.com/evepupil/knife-wiki/releases/latest/download/<filename>");
    expect(notes).toContain("| `example-dataset.zip` | Archive containing all files | 4.0 KB |");
    expect(notes).toContain("| `llms.txt` | AI index | 512 B |");
  });
});
