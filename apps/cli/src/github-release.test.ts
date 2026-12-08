import { describe, expect, it } from "vitest";
import {
  classifyGhError,
  createGithubRelease,
  ensureGhAuthenticated,
  listReleaseTags,
  type GhCommandResult,
  type GhRunner,
} from "./github-release.js";

function fakeGh(respond: (args: readonly string[]) => GhCommandResult): {
  readonly gh: GhRunner;
  readonly calls: (readonly string[])[];
} {
  const calls: (readonly string[])[] = [];
  return {
    calls,
    gh(args) {
      calls.push(args);
      return Promise.resolve(respond(args));
    },
  };
}

describe("github release client", () => {
  it("checks gh auth status without shell concatenation", async () => {
    const { gh, calls } = fakeGh(() => ({ ok: true, status: 0, stdout: "Logged in", stderr: "" }));
    await expect(ensureGhAuthenticated(gh, "C:/proj")).resolves.toBeUndefined();
    expect(calls).toEqual([["auth", "status"]]);
  });

  it("reports clear errors when gh is missing, not logged in, or offline", async () => {
    const missing = fakeGh(() => ({
      ok: false,
      status: null,
      stdout: "",
      stderr: "spawn gh ENOENT",
      errorCode: "ENOENT",
    }));
    await expect(ensureGhAuthenticated(missing.gh, "C:/proj")).rejects.toThrow(/找不到 gh 命令行工具/);

    const loggedOut = fakeGh(() => ({
      ok: false,
      status: 1,
      stdout: "",
      stderr: "You are not logged into any GitHub hosts. To log in, run: gh auth login",
    }));
    await expect(ensureGhAuthenticated(loggedOut.gh, "C:/proj")).rejects.toThrow(/gh auth login/);

    const offline = fakeGh(() => ({
      ok: false,
      status: 1,
      stdout: "",
      stderr: "error connecting to api.github.com: dial tcp: lookup api.github.com: no such host",
    }));
    await expect(ensureGhAuthenticated(offline.gh, "C:/proj")).rejects.toThrow(/连接 GitHub 失败/);
  });

  it("lists existing release tags from JSON output", async () => {
    const { gh, calls } = fakeGh(() => ({
      ok: true,
      status: 0,
      stdout: JSON.stringify([{ tagName: "data-2026.12.08" }, { tagName: "data-2026.12.07" }]),
      stderr: "",
    }));
    const tags = await listReleaseTags(gh, "C:/proj", "evepupil/wiki");
    expect(tags).toEqual(["data-2026.12.08", "data-2026.12.07"]);
    expect(calls[0]).toEqual(["release", "list", "--repo", "evepupil/wiki", "--limit", "100", "--json", "tagName"]);
  });

  it("creates a GitHub Release with direct argument arrays and parses the returned URL", async () => {
    const { gh, calls } = fakeGh(() => ({
      ok: true,
      status: 0,
      stdout: "https://github.com/evepupil/wiki/releases/tag/data-2026.12.08\n",
      stderr: "",
    }));
    const created = await createGithubRelease(gh, "C:/proj", {
      githubRepo: "evepupil/wiki",
      tag: "data-2026.12.08",
      title: "Knife Index Dataset (data-2026.12.08)",
      notes: "Notes with spaces and `backticks`",
      assetFiles: ["C:/tmp/a.zip", "C:/tmp/a.csv"],
    });
    expect(created).toEqual({
      tag: "data-2026.12.08",
      url: "https://github.com/evepupil/wiki/releases/tag/data-2026.12.08",
    });
    expect(calls[0]).toEqual([
      "release",
      "create",
      "data-2026.12.08",
      "C:/tmp/a.zip",
      "C:/tmp/a.csv",
      "--repo",
      "evepupil/wiki",
      "--title",
      "Knife Index Dataset (data-2026.12.08)",
      "--notes",
      "Notes with spaces and `backticks`",
      "--latest",
    ]);
  });

  it("classifies repository access, empty repo and duplicate tag failures", () => {
    expect(
      classifyGhError(
        { ok: false, status: 1, stdout: "", stderr: "GraphQL: Could not resolve to a Repository" },
        "evepupil/missing",
      ),
    ).toContain("无法访问 GitHub 仓库 evepupil/missing");
    expect(
      classifyGhError({ ok: false, status: 1, stdout: "", stderr: "Repository is empty" }, "evepupil/empty"),
    ).toContain("还没有初始提交");
    expect(
      classifyGhError(
        { ok: false, status: 1, stdout: "", stderr: "Release.tag_name already exists" },
        "evepupil/wiki",
        "v1.0.0",
      ),
    ).toContain("v1.0.0 已存在");
  });
});
