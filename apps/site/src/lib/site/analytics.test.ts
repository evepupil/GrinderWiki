import { describe, expect, it } from "vitest";
import { gaInitScript, gaScriptUrl } from "./analytics";

describe("Google Analytics helper", () => {
  it("builds the gtag script URL for a valid GA4 measurement ID", () => {
    expect(gaScriptUrl("G-XXHHCDLNK5")).toBe("https://www.googletagmanager.com/gtag/js?id=G-XXHHCDLNK5");
  });

  it("guards GA4 reporting to the production hostname when origin is configured", () => {
    const script = gaInitScript("G-XXHHCDLNK5", "https://grinderwiki.com");
    expect(script).toContain('if(location.hostname!=="grinderwiki.com")window["ga-disable-G-XXHHCDLNK5"]=true;');
    expect(script).toContain('gtag("config","G-XXHHCDLNK5");');
  });

  it("omits the hostname guard when origin is not yet set", () => {
    const script = gaInitScript("G-XXHHCDLNK5", null);
    expect(script).not.toContain("ga-disable-");
    expect(script).toContain('gtag("config","G-XXHHCDLNK5");');
  });

  it("rejects malformed measurement IDs", () => {
    expect(() => gaScriptUrl("UA-12345-1")).toThrow();
    expect(() => gaInitScript('G-123";alert(1)//', "https://grinderwiki.com")).toThrow();
  });
});
