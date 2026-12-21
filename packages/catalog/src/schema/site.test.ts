import { describe, expect, it } from "vitest";
import { InputError } from "../issues.js";
import { parseSite, publishedLocales } from "./site.js";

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

  it("publishes every language unless it says published: false, never leaving out the default one", () => {
    const later = { ...site, locales: [site.locales[0], { ...site.locales[1], published: false }] };
    expect(publishedLocales(parseSite(site)).map((locale) => locale.code)).toEqual(["en", "de"]);
    expect(publishedLocales(parseSite(later)).map((locale) => locale.code)).toEqual(["en"]);
    expect(parseSite(site).locales[0]).not.toHaveProperty("published");
    expect(() => parseSite({ ...site, locales: [{ ...site.locales[0], published: false }] })).toThrow(InputError);
  });

  it("keeps the official origin without a trailing slash and refuses a path", () => {
    expect(parseSite({ ...site, origin: "https://example.com/" }).origin).toBe("https://example.com");
    expect(() => parseSite({ ...site, origin: "https://example.com/grinders" })).toThrow(InputError);
  });

  it("takes an optional age check, off unless the site turns it on", () => {
    expect(parseSite(site).ageGate).toBeUndefined();
    expect(parseSite({ ...site, ageGate: true }).ageGate).toBe(true);
    expect(() => parseSite({ ...site, ageGate: "yes" })).toThrow(InputError);
  });

  it("takes an optional Cloudflare Worker name", () => {
    expect(parseSite({ ...site, workerName: "grinder-wiki" }).workerName).toBe("grinder-wiki");
    expect(parseSite(site)).not.toHaveProperty("workerName");
    expect(() => parseSite({ ...site, workerName: "Grinder Wiki" })).toThrow(InputError);
    expect(() => parseSite({ ...site, workerName: "grinder-" })).toThrow(InputError);
  });

  it("takes an optional GitHub repository in owner/repo form", () => {
    expect(parseSite(site)).not.toHaveProperty("githubRepo");
    expect(parseSite({ ...site, githubRepo: "evepupil/grinders-data" }).githubRepo).toBe("evepupil/grinders-data");
    expect(parseSite({ ...site, githubRepo: "a/repo.v2_data-1" }).githubRepo).toBe("a/repo.v2_data-1");

    for (const invalid of [
      "",
      "grinders",
      "https://github.com/evepupil/grinders-data",
      "evepupil/grinders/extra",
      "evepupil/grinders data",
      "-evepupil/grinders",
      "evepupil-/grinders",
      "evepupil/.",
      "evepupil/..",
      "evepupil/grinders.git",
      "/grinders",
      "evepupil/",
      123,
    ]) {
      expect(() => parseSite({ ...site, githubRepo: invalid })).toThrow(InputError);
    }
  });

  it("takes an optional GA4 measurement ID", () => {
    expect(parseSite(site)).not.toHaveProperty("gaMeasurementId");
    expect(parseSite({ ...site, gaMeasurementId: "G-XXHHCDLNK5" }).gaMeasurementId).toBe("G-XXHHCDLNK5");

    for (const invalid of ["", "UA-123456-1", "g-xxhhcdlnk5", "G-123", "G-XXHH CDLN", "GTM-XXXXXXX", 123]) {
      expect(() => parseSite({ ...site, gaMeasurementId: invalid })).toThrow(InputError);
    }
  });
});
