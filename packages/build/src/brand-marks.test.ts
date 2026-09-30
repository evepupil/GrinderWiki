import { describe, expect, it } from "vitest";
import { markTone } from "./brand-marks.js";

function pixels(...rgba: number[][]): Uint8Array {
  return Uint8Array.from(rgba.flat());
}

describe("markTone", () => {
  it("treats a white logo on a transparent background as light, so it gets a dark tile", () => {
    expect(markTone(pixels([255, 255, 255, 255], [250, 250, 250, 255], [0, 0, 0, 0]))).toBe("light");
  });

  it("treats a black or colored logo as dark", () => {
    expect(markTone(pixels([20, 20, 20, 255], [0, 0, 0, 0]))).toBe("dark");
    expect(markTone(pixels([214, 47, 69, 255]))).toBe("dark");
  });

  it("ignores transparent pixels and treats an empty image as dark", () => {
    expect(markTone(pixels([255, 255, 255, 0]))).toBe("dark");
  });
});
