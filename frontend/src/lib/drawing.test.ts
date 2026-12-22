import { describe, expect, it } from "vitest";
import { hits, isShape, type Shape } from "./drawing";

const shape = (tool: Shape["tool"], pts: number[]): Shape => ({ id: "1", tool, color: "#000000", size: 4, pts });

describe("drawing", () => {
  it("erases along a stroke but not far from it", () => {
    const line = shape("line", [0, 0, 100, 0]);
    expect(hits(line, 50, 5)).toBe(true);
    expect(hits(line, 50, 60)).toBe(false);
  });
  it("treats rectangles and ellipses as outlines", () => {
    expect(hits(shape("rect", [0, 0, 100, 100]), 50, 0)).toBe(true);
    expect(hits(shape("rect", [0, 0, 100, 100]), 50, 50)).toBe(false);
    expect(hits(shape("ellipse", [0, 0, 100, 100]), 100, 50)).toBe(true);
  });
  it("rejects malformed shapes", () => {
    expect(isShape(shape("pen", [1, 2]))).toBe(true);
    expect(isShape({ tool: "pen", pts: ["a", "b"], size: 1 })).toBe(false);
  });
});
