import { writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { loadSiteContext } from "../site-config.js";
import { argAfter, exampleProject, fakeRunner, type ExtraLocale } from "../translate/test-support.js";
import { checkTranslations, type DeployOptions } from "./deploy.js";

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
