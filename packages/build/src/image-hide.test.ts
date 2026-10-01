import { describe, expect, it } from "vitest";
import type { SourceEvidence, StoredImage, StoredProduct } from "@wiki-forge/catalog";
import { hideImages } from "./image-hide.js";

const evidence: SourceEvidence = {
  url: "https://a.com/p",
  title: "Page",
  retrievedAt: "2026-09-29T10:00:00Z",
  excerpt: "x",
  kind: "official",
};

const photo = (sha: string): StoredImage => ({
  bytes: new Uint8Array(),
  mimeType: "image/png",
  sha256: sha,
  width: 10,
  height: 10,
  alt: "Photo",
  source: evidence,
});

const product = (slug: string, shas: string[]): StoredProduct => ({
  slug,
  brand: "Acme",
  model: slug,
  aliases: [],
  officialUrl: "https://a.com/p",
  marketEvidence: evidence,
  availability: "available",
  availabilitySource: evidence,
  facts: {},
  unresolvedFacts: [],
  images: shas.map(photo),
  relations: null,
});

const one = product("acme-one", ["aaaaaaaa11112222", "bbbbbbbb33334444", "cccccccc55556666"]);
const two = product("acme-two", ["dddddddd77778888"]);

describe("hideImages", () => {
  it("drops the pictures whose checksum starts with a listed prefix and keeps the order of the rest", () => {
    const result = hideImages([one, two], { "acme-one": ["bbbbbbbb"] });
    expect(result.products[0]?.images.map((image) => image.sha256)).toEqual(["aaaaaaaa11112222", "cccccccc55556666"]);
    expect(result.products[1]).toBe(two);
    expect(result.hidden).toBe(1);
    expect(result.problems).toEqual([]);
  });

  it("can hide several pictures of a product, also by a longer prefix and in capital letters", () => {
    const result = hideImages([one], { "acme-one": ["BBBBBBBB3333", "cccccccc"] });
    expect(result.products[0]?.images.map((image) => image.sha256)).toEqual(["aaaaaaaa11112222"]);
    expect(result.hidden).toBe(2);
  });

  it("leaves the product alone and reports a prefix that is too short, matches nothing, or matches two pictures", () => {
    const twin = product("acme-twin", ["abcdef0011", "abcdef0022"]);
    const result = hideImages([one, twin], {
      "acme-one": ["aaaa", "eeeeeeee", "zzzzzzzz"],
      "acme-twin": ["abcdef00"],
    });
    expect(result.products[0]).toBe(one);
    expect(result.products[1]).toBe(twin);
    expect(result.hidden).toBe(0);
    expect(result.problems).toHaveLength(4);
    expect(result.problems.join("\n")).toContain("至少 8 位");
    expect(result.problems.join("\n")).toContain("对不上这款的任何一张图");
    expect(result.problems.join("\n")).toContain("对上了多张图");
  });

  it("reports an entry for a product that is not in the catalog", () => {
    const result = hideImages([one], { "acme-gone": ["aaaaaaaa"] });
    expect(result.hidden).toBe(0);
    expect(result.problems).toEqual(["acme-gone：主库里没有这款，images.json 里这一条用不上"]);
  });

  it("does nothing without a list", () => {
    const result = hideImages([one, two], {});
    expect(result.products).toEqual([one, two]);
    expect(result.hidden).toBe(0);
  });
});
