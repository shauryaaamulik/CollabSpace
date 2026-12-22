import { describe, expect, it } from "vitest";
import { COLORS, freeColor, readPeers, safeColor } from "./presence";

const state = (name: string, color: string) => ({ user: { name, color } });

describe("presence", () => {
  it("lists others with lowercase names", () => {
    const peers = readPeers(new Map([[1, state("Asha", COLORS[0])], [2, state("Ben K", COLORS[1])]]), 1);
    expect(peers.map((p) => p.name)).toEqual(["ben k"]);
  });
  it("gives the later joiner a different colour", () => {
    const states = new Map([[1, state("a", COLORS[0])], [2, state("b", COLORS[0])]]);
    expect(freeColor(states, 1)).toBeNull();
    expect(freeColor(states, 2)).toBe(COLORS[1]);
  });
  it("rejects anything but a hex colour", () => {
    expect(safeColor("red; background:url(x)")).toBe(COLORS[0]);
  });
});
