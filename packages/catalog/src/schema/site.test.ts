import { describe, expect, it } from "vitest";
import { InputError } from "../issues.js";
import { parseSite } from "./site.js";

const site = {
  id: "grinders",
  name: "Grinder Index",
  origin: null,
  contactEmail: "hello@grinderindex.com",
  accentColor: "#D62F45",
  accentColorDark: "#F0566A",
  adsEnabled: false,
  defaultLocale: "en",
  locales: [
    { code: "en", tag: "en-US", label: "English (US)", units: "us" },
    { code: "de", tag: "de-DE", label: "Deutsch", units: "metric" },
  ],
};

describe("parseSite", () => {
  it("accepts a site with its languages", () => {
    expect(parseSite(site).locales.map((locale) => locale.code)).toEqual(["en", "de"]);
  });

  it("needs the default language among the languages, each only once", () => {
    expect(() => parseSite({ ...site, defaultLocale: "fr" })).toThrow(InputError);
    expect(() => parseSite({ ...site, locales: [...site.locales, site.locales[1]] })).toThrow(InputError);
  });

  it("checks language codes, tags and unit systems", () => {
    const bad = (locale: object) => () => parseSite({ ...site, locales: [site.locales[0], locale] });
    expect(bad({ code: "DE", tag: "de-DE", label: "Deutsch", units: "metric" })).toThrow(InputError);
    expect(bad({ code: "de", tag: "de_DE", label: "Deutsch", units: "metric" })).toThrow(InputError);
    expect(bad({ code: "de", tag: "de-DE", label: "Deutsch", units: "imperial" })).toThrow(InputError);
  });
});
