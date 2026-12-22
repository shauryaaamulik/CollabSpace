/** What each person shares about themselves while a file is open. */

export const COLORS = [
  "#2563eb", "#db2777", "#059669", "#d97706", "#7c3aed",
  "#dc2626", "#0891b2", "#65a30d", "#c026d3", "#ea580c",
];

export type Point = { x: number; y: number };

export type Peer = {
  id: number;
  name: string;
  color: string;
  cell?: string;
  pointer?: Point;
  draft?: unknown;
};

type States = Map<number, Record<string, unknown>>;

export const colorFor = (id: number) => COLORS[id % COLORS.length];

/** Peer input ends up in style attributes, so only plain hex colours pass. */
export const safeColor = (value: unknown, fallback = COLORS[0]) =>
  typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;

export function readPeers(states: States, self: number): Peer[] {
  const out: Peer[] = [];
  for (const [id, state] of states) {
    if (id === self) continue;
    const user = state.user as { name?: unknown; color?: unknown } | undefined;
    if (!user) continue;
    const p = state.pointer as Point | null | undefined;
    out.push({
      id,
      name: String(user.name ?? "someone").slice(0, 60).toLowerCase(),
      color: safeColor(user.color),
      cell: typeof state.cell === "string" ? state.cell : undefined,
      pointer: p && Number.isFinite(p.x) && Number.isFinite(p.y) ? p : undefined,
      draft: state.draft,
    });
  }
  return out.sort((a, b) => a.id - b.id);
}

/**
 * A replacement colour when someone with a lower id already uses ours, so two
 * people end up with different colours. Returns null when no change is needed.
 */
export function freeColor(states: States, self: number): string | null {
  const colorOf = (s?: Record<string, unknown>) => (s?.user as { color?: string } | undefined)?.color;
  const mine = colorOf(states.get(self));
  const clash = [...states].some(([id, s]) => id < self && colorOf(s) === mine);
  if (!clash) return null;
  const used = new Set([...states.values()].map(colorOf));
  return COLORS.find((c) => !used.has(c)) ?? null;
}
