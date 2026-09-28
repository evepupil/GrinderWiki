import { describe, expect, it } from "vitest";
import { formatBurr, formatCapacity, formatLength, formatWeight, gramsToPounds, poundsToGrams } from "./format";

describe("formatWeight", () => {
  it("shows pounds with kilograms in parentheses for heavy grinders", () => {
    expect(formatWeight({ min: 3100, max: 3100 })).toEqual({ us: "6.8 lb", metric: "3.1 kg" });
  });

  it("keeps grams for metric values under a kilogram", () => {
    expect(formatWeight({ min: 480, max: 480 })).toEqual({ us: "1.1 lb", metric: "480 g" });
  });

  it("switches to ounces below one pound", () => {
    expect(formatWeight({ min: 400, max: 400 })).toEqual({ us: "14.1 oz", metric: "400 g" });
  });
});

describe("formatCapacity", () => {
  it("keeps manufacturer ranges as ranges in both units", () => {
    expect(formatCapacity({ min: 35, max: 40 })).toEqual({ us: "1.2–1.4 oz", metric: "35–40 g" });
  });
});

describe("formatBurr and formatLength", () => {
  it("keeps burrs in millimetres, the unit US retailers use", () => {
    expect(formatBurr({ min: 48, max: 48 })).toBe("48 mm");
    expect(formatBurr({ min: 38, max: 40 })).toBe("38–40 mm");
  });

  it("shows inches with millimetres for dimensions", () => {
    expect(formatLength({ min: 340, max: 340 })).toEqual({ us: "13.4 in", metric: "340 mm" });
  });
});

describe("pound conversion", () => {
  it("round-trips between grams and pounds", () => {
    expect(poundsToGrams(gramsToPounds(1234))).toBeCloseTo(1234, 6);
    expect(poundsToGrams(1)).toBeCloseTo(453.59237, 5);
  });
});
