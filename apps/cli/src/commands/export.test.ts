import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { SiteContext } from "../site-config.js";
import { readImageHideList } from "./export.js";

let directory = "";

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), "images-json-"));
});

afterEach(() => {
  rmSync(directory, { recursive: true, force: true });
});

function siteWith(content: string | null): SiteContext {
  const file = join(directory, "images.json");
  if (content !== null) writeFileSync(file, content);
  return { imageHideFile: file } as SiteContext;
}

describe("readImageHideList", () => {
  it("is empty when the site has no images.json", () => {
    expect(readImageHideList(siteWith(null))).toEqual({});
  });

  it("reads the product to checksum prefixes list", () => {
    const site = siteWith(JSON.stringify({ hide: { "acme-one": ["aaaaaaaa", "bbbbbbbb"], "acme-two": [] } }));
    expect(readImageHideList(site)).toEqual({ "acme-one": ["aaaaaaaa", "bbbbbbbb"], "acme-two": [] });
  });

  it("rejects a file that is not shaped like { hide: { slug: [prefix] } }", () => {
    expect(() => readImageHideList(siteWith(JSON.stringify({ other: 1 })))).toThrow(/hide/);
    expect(() => readImageHideList(siteWith(JSON.stringify({ hide: ["x"] })))).toThrow(/hide/);
    expect(() => readImageHideList(siteWith(JSON.stringify({ hide: { "acme-one": "aaaaaaaa" } })))).toThrow(/acme-one/);
    expect(() => readImageHideList(siteWith(JSON.stringify({ hide: { "acme-one": [1] } })))).toThrow(/acme-one/);
  });
});
