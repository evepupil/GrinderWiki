import { describe, expect, it } from "vitest";
import { countryCodeFromName, countryName, isCountryCode } from "./countries.js";

describe("countries", () => {
  it("accepts assigned two-letter codes only", () => {
    expect(isCountryCode("IT")).toBe(true);
    expect(isCountryCode("TW")).toBe(true);
    expect(isCountryCode("EU")).toBe(false);
    expect(isCountryCode("it")).toBe(false);
  });

  it("turns English country names and common spellings into codes", () => {
    expect(countryCodeFromName("Italy")).toBe("IT");
    expect(countryCodeFromName("ITALY")).toBe("IT");
    expect(countryCodeFromName("Liechtenstein")).toBe("LI");
    expect(countryCodeFromName("USA")).toBe("US");
    expect(countryCodeFromName("de")).toBe("DE");
    expect(countryCodeFromName("Atlantis")).toBeNull();
  });

  it("shows an English name for a code", () => {
    expect(countryName("DE")).toBe("Germany");
  });
});
