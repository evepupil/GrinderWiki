import { describe, expect, it } from "vitest";
import { PLACEHOLDER_SLUG, slugParams } from "./static-params";

describe("slugParams", () => {
  it("gives one page per slug, and a placeholder when there is none so the static export still builds", () => {
    expect(slugParams(["jp", "us"])).toEqual([{ slug: "jp" }, { slug: "us" }]);
    expect(slugParams([])).toEqual([{ slug: PLACEHOLDER_SLUG }]);
  });
});
