import { describe, expect, it } from "vitest";
import { matchesQuery, normalizeForSearch, suggest } from "./search";

const items = [
  { brand: "Baratza", model: "Encore ESP", aliases: ["ZCG495"] },
  { brand: "Baratza", model: "Forté AP", aliases: [] },
  { brand: "1Zpresso", model: "J-Ultra", aliases: [] },
  { brand: "Timemore", model: "Chestnut S3", aliases: ["S3"] },
];

describe("normalizeForSearch", () => {
  it("ignores case, accents, spaces and hyphens", () => {
    expect(normalizeForSearch(" Forté-AP ")).toBe("forteap");
  });
});

describe("matchesQuery", () => {
  it("finds a model however the spacing and hyphens are typed", () => {
    expect(matchesQuery(items[2]!, "j ultra")).toBe(true);
    expect(matchesQuery(items[2]!, "JULTRA")).toBe(true);
    expect(matchesQuery(items[1]!, "forte")).toBe(true);
  });

  it("matches brand plus model and aliases", () => {
    expect(matchesQuery(items[0]!, "baratza encore")).toBe(true);
    expect(matchesQuery(items[0]!, "zcg495")).toBe(true);
    expect(matchesQuery(items[0]!, "vario")).toBe(false);
  });

  it("treats an empty query as no condition", () => {
    expect(matchesQuery(items[0]!, "  ")).toBe(true);
  });
});

describe("suggest", () => {
  it("lists prefix matches before matches in the middle", () => {
    expect(suggest(items, "s3").map((i) => i.model)).toEqual(["Chestnut S3"]);
    expect(suggest(items, "ultra").map((i) => i.model)).toEqual(["J-Ultra"]);
    // 「Encore」以 e 开头排第一；其余只在中间含 e，按品牌、型号排。
    expect(suggest(items, "e").map((i) => i.model)).toEqual(["Encore ESP", "J-Ultra", "Forté AP", "Chestnut S3"]);
  });

  it("respects the limit and returns nothing for an empty query", () => {
    expect(suggest(items, "a", 2)).toHaveLength(2);
    expect(suggest(items, "")).toEqual([]);
  });
});
