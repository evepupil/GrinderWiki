import { describe, expect, it } from "vitest";
import { hasLineage, lineageOf } from "./relations";
import { makeProduct } from "./test-fixtures";

describe("lineageOf", () => {
  const c3 = makeProduct({
    slug: "timemore-c3",
    brand: "Timemore",
    model: "Chestnut C3",
    relations: { series: "Chestnut C", family: null, previousSlug: null, variantSlugs: [] },
  });
  const c3s = makeProduct({
    slug: "timemore-c3s",
    brand: "Timemore",
    model: "Chestnut C3S",
    relations: { series: "chestnut c", family: null, previousSlug: null, variantSlugs: [] },
  });
  const c5Pro = makeProduct({
    slug: "timemore-c5-pro",
    brand: "Timemore",
    model: "Chestnut C5 Pro",
    relations: { series: "Chestnut C", family: null, previousSlug: "timemore-c3", variantSlugs: [] },
  });
  const otherBrandSameSeries = makeProduct({
    slug: "other-c",
    brand: "Other",
    model: "C1",
    relations: { series: "Chestnut C", family: null, previousSlug: null, variantSlugs: [] },
  });
  const orphanNext = makeProduct({
    slug: "timemore-c6",
    brand: "Timemore",
    model: "Chestnut C6",
    relations: { series: null, family: null, previousSlug: "missing-slug", variantSlugs: [] },
  });
  const omega = makeProduct({
    slug: "mazzer-omega",
    brand: "Mazzer",
    model: "Omega",
    relations: { series: null, family: null, previousSlug: null, variantSlugs: ["mazzer-omega-x"] },
  });
  const omegaX = makeProduct({
    slug: "mazzer-omega-x",
    brand: "Mazzer",
    model: "Omega X",
    relations: null,
  });

  const pool = [c3, c3s, c5Pro, otherBrandSameSeries, orphanNext, omega, omegaX];

  it("links predecessor and successor and leaves them out of duplicate series peers", () => {
    const c5Lineage = lineageOf(c5Pro, pool);
    expect(c5Lineage.previous?.slug).toBe("timemore-c3");
    expect(c5Lineage.next).toEqual([]);
    expect(c5Lineage.seriesName).toBe("Chestnut C");
    expect(c5Lineage.seriesPeers.map((item) => item.slug)).toEqual(["timemore-c3s"]);
    expect(hasLineage(c5Lineage)).toBe(true);

    const c3Lineage = lineageOf(c3, pool);
    expect(c3Lineage.previous).toBeNull();
    expect(c3Lineage.next.map((item) => item.slug)).toEqual(["timemore-c5-pro"]);
    expect(c3Lineage.seriesPeers.map((item) => item.slug)).toEqual(["timemore-c3s"]);
  });

  it("ignores missing targets and keeps series matching scoped to the same brand", () => {
    const lineage = lineageOf(orphanNext, pool);
    expect(lineage.previous).toBeNull();
    expect(hasLineage(lineage)).toBe(false);

    const otherLineage = lineageOf(otherBrandSameSeries, pool);
    expect(otherLineage.seriesPeers).toEqual([]);
    expect(hasLineage(otherLineage)).toBe(false);
  });

  it("connects variant pairs in both directions even when only one record lists it", () => {
    expect(lineageOf(omega, pool).seriesPeers.map((item) => item.slug)).toEqual(["mazzer-omega-x"]);
    expect(lineageOf(omegaX, pool).seriesPeers.map((item) => item.slug)).toEqual(["mazzer-omega"]);
  });
});
