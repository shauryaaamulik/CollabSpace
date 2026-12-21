import { describe, expect, it } from "vitest";
import { createEvaluator } from "./formula";

const run = (cells: Record<string, string>) => createEvaluator((r) => cells[r] ?? "");

describe("formulas", () => {
  it("does arithmetic with precedence", () => {
    expect(run({ A1: "=1+2*3^2" })("A1")).toBe("19");
    expect(run({ A1: "=-(2+3)" })("A1")).toBe("-5");
  });
  it("follows references and ranges", () => {
    const show = run({ A1: "10", A2: "20", A3: "=SUM(A1:A2)", B1: "=AVERAGE(A1:A3)", B2: '=IF(A3>25,"big","small")' });
    expect(show("A3")).toBe("30");
    expect(show("B1")).toBe("20");
    expect(show("B2")).toBe("big");
  });
  it("reports errors", () => {
    const show = run({ A1: "=B1", B1: "=A1", C1: "=1/0", D1: "=NOPE(1)", E1: "=1+", F1: "=ZZ1", G1: "=C1+1" });
    expect(show("A1")).toBe("#CYCLE");
    expect(show("C1")).toBe("#DIV/0");
    expect(show("D1")).toBe("#NAME");
    expect(show("E1")).toBe("#ERR");
    expect(show("F1")).toBe("#REF");
    expect(show("G1")).toBe("#DIV/0");
  });
  it("leaves plain text alone", () => {
    expect(run({ A1: "hello" })("A1")).toBe("hello");
  });
});
