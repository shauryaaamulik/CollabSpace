import type { Peer } from "@/lib/presence";

/** Other people's mouse pointers, drawn over a shared surface. */
export default function Cursors({ peers, scale = 1 }: { peers: Peer[]; scale?: number }) {
  return (
    <div className="cursors" aria-hidden>
      {peers.map(
        (p) =>
          p.pointer && (
            <div
              key={p.id}
              className="cursor"
              style={{ transform: `translate(${p.pointer.x * scale}px, ${p.pointer.y * scale}px)` }}
            >
              <svg width="18" height="18" viewBox="0 0 18 18">
                <path d="M1 1l6 16 2.5-7L17 7.500z" fill={p.color} stroke="#fff" strokeWidth="1.2" />
              </svg>
              <span style={{ background: p.color }}>{p.name}</span>
            </div>
          ),
      )}
    </div>
  );
}
