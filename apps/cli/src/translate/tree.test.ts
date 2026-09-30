import { describe, expect, it } from "vitest";
import { countLeaves, hasPath, subsetByPaths } from "./tree.js";
import type { MessageTree } from "./types.js";

const tree: MessageTree = {
  nav: { brands: "Brands", home: "{site} home" },
  params: { weight: { options: { "0.5-2": "0.5–2 kg", light: "Light" }, guide: ["One.", "Two."] } },
  count: "{count} items",
};

describe("subsetByPaths", () => {
  it("keeps the groups and the order of the original", () => {
    const subset = subsetByPaths(tree, [["count"], ["nav", "home"]]);
    expect(JSON.stringify(subset)).toBe('{"count":"{count} items","nav":{"home":"{site} home"}}');
  });

  it("follows path segments that themselves contain a dot, and takes a whole list of paragraphs", () => {
    const subset = subsetByPaths(tree, [
      ["params", "weight", "options", "0.5-2"],
      ["params", "weight", "guide"],
    ]);
    expect(subset).toEqual({ params: { weight: { options: { "0.5-2": "0.5–2 kg" }, guide: ["One.", "Two."] } } });
  });

  it("skips paths the original does not have", () => {
    expect(
      subsetByPaths(tree, [
        ["nav", "cart"],
        ["nope", "at", "all"],
        ["nav", "brands", "deeper"],
      ]),
    ).toEqual({});
  });
});

describe("countLeaves and hasPath", () => {
  it("counts a sentence or a list of paragraphs as one place each", () => {
    expect(countLeaves(tree)).toBe(6);
    expect(countLeaves({})).toBe(0);
  });

  it("tells whether a group or a sentence exists", () => {
    expect(hasPath(tree, ["nav"])).toBe(true);
    expect(hasPath(tree, ["nav", "home"])).toBe(true);
    expect(hasPath(tree, ["nav", "cart"])).toBe(false);
    expect(hasPath(tree, ["count", "deeper"])).toBe(false);
  });
});
