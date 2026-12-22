"use client";

import { useEffect, useMemo, useReducer, useRef, useState, type ClipboardEvent, type KeyboardEvent } from "react";
import * as Y from "yjs";
import { cellRef, COLS, createEvaluator, ROWS } from "@/lib/formula";
import { safeColor, type Peer } from "@/lib/presence";
import type { Awareness } from "y-protocols/awareness";
import { AlignCenter, AlignLeft, AlignRight, Bold, Download, Italic, PaintBucket, Palette } from "lucide-react";

const LOCAL = "local-edit";

type CellStyle = { b?: boolean; i?: boolean; a?: "left" | "center" | "right"; c?: string; bg?: string };
type Props = { doc: Y.Doc; awareness: Awareness; canWrite: boolean; title: string; peers: Peer[] };

export default function Sheet({ doc, awareness, canWrite, title, peers }: Props) {
  const cells = useMemo(() => doc.getMap<string>("cells"), [doc]);
  const styles = useMemo(() => doc.getMap<CellStyle>("styles"), [doc]);
  const [version, bump] = useReducer((n: number) => n + 1, 0);
  const [sel, setSel] = useState<[number, number]>([0, 0]);
  const [draft, setDraft] = useState<string | null>(null);
  const grid = useRef<HTMLDivElement>(null);
  const undo = useRef<Y.UndoManager | null>(null);
  const ref = cellRef(...sel);

  useEffect(() => {
    cells.observe(bump);
    styles.observe(bump);
    undo.current = new Y.UndoManager([cells, styles], { trackedOrigins: new Set([LOCAL]) });
    bump();
    return () => {
      cells.unobserve(bump);
      styles.unobserve(bump);
      undo.current?.destroy();
    };
  }, [cells, styles]);

  const style = (r: string) => styles.get(r);
  const restyle = (patch: Partial<CellStyle>) => {
    if (!canWrite) return;
    doc.transact(() => styles.set(ref, { ...styles.get(ref), ...patch }), LOCAL);
  };

  // Recomputed on every change; `version` marks when the map was edited.
  const show = useMemo(() => createEvaluator((r) => cells.get(r) ?? ""), [cells, version]);

  const write = (entries: [string, string][]) => {
    if (!canWrite) return;
    doc.transact(() => {
      for (const [r, v] of entries) {
        if (v === "") cells.delete(r);
        else cells.set(r, v);
      }
    }, LOCAL);
  };

  const commit = () => {
    if (draft !== null && draft !== (cells.get(ref) ?? "")) write([[ref, draft]]);
    setDraft(null);
  };

  const select = (col: number, row: number) => {
    commit();
    const next: [number, number] = [Math.max(0, Math.min(COLS - 1, col)), Math.max(0, Math.min(ROWS - 1, row))];
    setSel(next);
    awareness.setLocalStateField("cell", cellRef(...next));
    grid.current?.focus();
    document.getElementById(`cell-${cellRef(...next)}`)?.scrollIntoView({ block: "nearest", inline: "nearest" });
  };

  const onKey = (e: KeyboardEvent) => {
    const [c, r] = sel;
    const editing = draft !== null;
    if (e.key === "Enter") {
      e.preventDefault();
      select(c, r + 1);
    } else if (e.key === "Tab") {
      e.preventDefault();
      select(c + (e.shiftKey ? -1 : 1), r);
    } else if (e.key === "Escape") {
      setDraft(null);
      grid.current?.focus();
    } else if (!editing && e.key.startsWith("Arrow")) {
      e.preventDefault();
      const [dc, dr] = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key]!;
      select(c + dc, r + dr);
    } else if (!editing && (e.key === "Delete" || e.key === "Backspace")) {
      write([[ref, ""]]);
    } else if (!editing && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
      e.preventDefault();
      if (e.shiftKey) undo.current?.redo();
      else undo.current?.undo();
    } else if (!editing && canWrite && e.key.length === 1 && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      setDraft(e.key);
    }
  };

  const onPaste = (e: ClipboardEvent) => {
    if (draft !== null) return;
    e.preventDefault();
    const rows = e.clipboardData.getData("text/plain").replace(/\r/g, "").replace(/\n$/, "").split("\n");
    const entries: [string, string][] = [];
    rows.forEach((line, dr) =>
      line.split("\t").forEach((v, dc) => {
        if (sel[0] + dc < COLS && sel[1] + dr < ROWS) entries.push([cellRef(sel[0] + dc, sel[1] + dr), v]);
      }),
    );
    write(entries);
  };

  const exportCsv = () => {
    let lastRow = 0;
    let lastCol = 0;
    for (const key of cells.keys()) {
      lastCol = Math.max(lastCol, key.charCodeAt(0) - 65);
      lastRow = Math.max(lastRow, Number(key.slice(1)) - 1);
    }
    const escape = (v: string) => {
      // Stop other spreadsheet apps from running text as a formula.
      const safe = /^[=+\-@]/.test(v) && !Number.isFinite(Number(v)) ? `'${v}` : v;
      return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
    };
    const lines = Array.from({ length: lastRow + 1 }, (_, r) =>
      Array.from({ length: lastCol + 1 }, (_, c) => escape(show(cellRef(c, r)))).join(","),
    );
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([lines.join("\n")], { type: "text/csv" }));
    a.download = `${title}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const peerAt = new Map(peers.filter((p) => p.cell).map((p) => [p.cell, p]));

  return (
    <div>
      <div className="row formula-bar">
        <strong className="ref">{ref}</strong>
        <input
          aria-label="Formula"
          value={draft ?? cells.get(ref) ?? ""}
          readOnly={!canWrite}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKey}
          onBlur={commit}
          placeholder="Value or formula, e.g. =SUM(A1:A5)"
        />
        <button className="tool" aria-label="Bold" aria-pressed={!!style(ref)?.b} onClick={() => restyle({ b: !style(ref)?.b })}><Bold size={16} /></button>
        <button className="tool" aria-label="Italic" aria-pressed={!!style(ref)?.i} onClick={() => restyle({ i: !style(ref)?.i })}><Italic size={16} /></button>
        <button className="tool" aria-label="Align left" onClick={() => restyle({ a: "left" })}><AlignLeft size={16} /></button>
        <button className="tool" aria-label="Align centre" onClick={() => restyle({ a: "center" })}><AlignCenter size={16} /></button>
        <button className="tool" aria-label="Align right" onClick={() => restyle({ a: "right" })}><AlignRight size={16} /></button>
        <label className="tool" title="Text colour"><Palette size={16} /><input type="color" aria-label="Text colour" value={safeColor(style(ref)?.c, "#111827")} onChange={(e) => restyle({ c: e.target.value })} /></label>
        <label className="tool" title="Fill colour"><PaintBucket size={16} /><input type="color" aria-label="Fill colour" value={safeColor(style(ref)?.bg, "#ffffff")} onChange={(e) => restyle({ bg: e.target.value })} /></label>
        <button className="tool" aria-label="Export CSV" title="Export CSV" onClick={exportCsv}><Download size={16} /></button>
      </div>
      <div className="sheet" ref={grid} tabIndex={0} onKeyDown={onKey} onPaste={onPaste}>
        <table>
          <thead>
            <tr>
              <th />
              {Array.from({ length: COLS }, (_, c) => (
                <th key={c}>{String.fromCharCode(65 + c)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Array.from({ length: ROWS }, (_, r) => (
              <tr key={r}>
                <th>{r + 1}</th>
                {Array.from({ length: COLS }, (_, c) => {
                  const id = cellRef(c, r);
                  const active = id === ref;
                  const peer = peerAt.get(id);
                  return (
                    <td
                      key={c}
                      id={`cell-${id}`}
                      className={active ? "active" : ""}
                      data-peer={peer?.name}
                      style={{
                        ...(peer ? { boxShadow: `inset 0 0 0 2px ${peer.color}`, ["--peer" as string]: peer.color } : {}),
                        fontWeight: style(id)?.b ? 700 : undefined,
                        fontStyle: style(id)?.i ? "italic" : undefined,
                        textAlign: ["left", "center", "right"].includes(style(id)?.a ?? "") ? style(id)?.a : undefined,
                        color: style(id)?.c ? safeColor(style(id)?.c) : undefined,
                        background: style(id)?.bg ? safeColor(style(id)?.bg) : undefined,
                      }}
                      onClick={() => !(active && draft !== null) && select(c, r)}
                      onDoubleClick={() => canWrite && setDraft(cells.get(id) ?? "")}
                    >
                      {active && draft !== null ? (
                        <input
                          autoFocus
                          value={draft}
                          onChange={(e) => setDraft(e.target.value)}
                          onKeyDown={(e) => {
                            e.stopPropagation();
                            onKey(e);
                          }}
                        />
                      ) : (
                        show(id)
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
