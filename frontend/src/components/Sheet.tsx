"use client";

import { useEffect, useMemo, useReducer, useRef, useState, type ClipboardEvent, type KeyboardEvent } from "react";
import * as Y from "yjs";
import { cellRef, COLS, createEvaluator, ROWS } from "@/lib/formula";
import type { Peer } from "@/lib/collab";

const LOCAL = "local-edit";

type Props = { doc: Y.Doc; canWrite: boolean; title: string; peers: Peer[]; setCursor: (c?: string) => void };

export default function Sheet({ doc, canWrite, title, peers, setCursor }: Props) {
  const cells = useMemo(() => doc.getMap<string>("cells"), [doc]);
  const [version, bump] = useReducer((n: number) => n + 1, 0);
  const [sel, setSel] = useState<[number, number]>([0, 0]);
  const [draft, setDraft] = useState<string | null>(null);
  const grid = useRef<HTMLDivElement>(null);
  const undo = useRef<Y.UndoManager | null>(null);
  const ref = cellRef(...sel);

  useEffect(() => {
    cells.observe(bump);
    undo.current = new Y.UndoManager(cells, { trackedOrigins: new Set([LOCAL]) });
    bump();
    return () => {
      cells.unobserve(bump);
      undo.current?.destroy();
    };
  }, [cells]);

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
    setCursor(cellRef(...next));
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

  const peerAt = new Map(peers.filter((p) => p.cursor).map((p) => [p.cursor, p]));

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
        <button onClick={exportCsv}>Export CSV</button>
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
                      style={peer ? { boxShadow: `inset 0 0 0 2px ${peer.color}` } : undefined}
                      title={peer?.name}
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
