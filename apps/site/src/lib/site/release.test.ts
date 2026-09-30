import { describe, expect, it } from "vitest";
import { isReleaseBuild, publishedOnly } from "./release";
import type { SiteBundle } from "./schema";
import { testSpec } from "./test-site";

function bundleWith(published: boolean | undefined): SiteBundle {
  const [english, german] = testSpec.site.locales;
  return {
    formatVersion: 1,
    site: {
      ...testSpec.site,
      locales: [english!, { ...german!, ...(published === undefined ? {} : { published }) }],
    },
    parameters: [...testSpec.parameters],
    display: testSpec.display,
    messages: { en: { nav: { brands: "Brands" } }, de: { nav: { brands: "Marken" } } },
    icons: testSpec.icons,
  };
}

describe("release builds", () => {
  it("only count as a release when the publish command sets WIKI_RELEASE=1", () => {
    expect(isReleaseBuild({ WIKI_RELEASE: "1" })).toBe(true);
    expect(isReleaseBuild({})).toBe(false);
    expect(isReleaseBuild({ WIKI_RELEASE: "0" })).toBe(false);
  });

  it("leave out languages marked published: false, with their text", () => {
    const released = publishedOnly(bundleWith(false));
    expect(released.site.locales.map((locale) => locale.code)).toEqual(["en"]);
    expect(Object.keys(released.messages)).toEqual(["en"]);
  });

  it("keep languages that are published or say nothing", () => {
    expect(publishedOnly(bundleWith(undefined)).site.locales).toHaveLength(2);
    expect(publishedOnly(bundleWith(true)).site.locales).toHaveLength(2);
  });
});
