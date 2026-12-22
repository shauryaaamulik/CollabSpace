"use client";

import { useEffect, useMemo, useReducer, useState, type FormEvent } from "react";
import type * as Y from "yjs";
import type { Awareness } from "y-protocols/awareness";
import type { Peer } from "@/lib/presence";
import { usePointer } from "@/lib/usePointer";
import Cursors from "./Cursors";

export type Column = { title: string; order: number };
export type Card = { title: string; column: string; order: number };

export default function Board({ doc, awareness, canWrite, peers }: { doc: Y.Doc; awareness: Awareness; canWrite: boolean; peers: Peer[] }) {
  const pointer = usePointer(awareness);
  const columns = useMemo(() => doc.getMap<Column>("columns"), [doc]);
  const cards = useMemo(() => doc.getMap<Card>("cards"), [doc]);
  const [, bump] = useReducer((n: number) => n + 1, 0);
  const [dragging, setDragging] = useState("");

  useEffect(() => {
    columns.observe(bump);
    cards.observe(bump);
    bump();
    return () => {
      columns.unobserve(bump);
      cards.unobserve(bump);
    };
  }, [columns, cards]);

  const sorted = <T extends { order: number }>(m: Y.Map<T>) =>
    [...m.entries()].sort(([a, x], [b, y]) => x.order - y.order || a.localeCompare(b));

  const add = (e: FormEvent<HTMLFormElement>, make: (title: string) => void) => {
    e.preventDefault();
    const input = e.currentTarget.elements.namedItem("title") as HTMLInputElement;
    const title = input.value.trim();
    if (title) make(title);
    input.value = "";
  };

  /** Puts a card at the end of a column, or before another card. */
  const move = (id: string, column: string, before?: string) => {
    const card = cards.get(id);
    if (!card || id === before) return;
    const others = sorted(cards).filter(([k, c]) => c.column === column && k !== id);
    const at = before ? others.findIndex(([k]) => k === before) : -1;
    let order = Date.now();
    if (at === 0) order = others[0][1].order - 1;
    else if (at > 0) order = (others[at - 1][1].order + others[at][1].order) / 2;
    cards.set(id, { ...card, column, order });
  };

  const removeColumn = (id: string) => {
    if (!confirm("Delete this column and its cards?")) return;
    doc.transact(() => {
      columns.delete(id);
      for (const [k, c] of cards) if (c.column === id) cards.delete(k);
    });
  };

  const list = sorted(columns);
  return (
    <div className="board-wrap" {...pointer}>
    <div className="board">
      {list.map(([colId, col]) => (
        <section
          key={colId}
          className="column"
          onDragOver={(e) => canWrite && e.preventDefault()}
          onDrop={() => move(dragging, colId)}
        >
          <header className="row">
            <h3>{col.title}</h3>
            {canWrite && (
              <button className="link" aria-label={`Delete column ${col.title}`} onClick={() => removeColumn(colId)}>
                ✕
              </button>
            )}
          </header>
          {sorted(cards)
            .filter(([, c]) => c.column === colId)
            .map(([id, card]) => (
              <article
                key={id}
                className="card"
                draggable={canWrite}
                onDragStart={() => setDragging(id)}
                onDrop={(e) => {
                  e.stopPropagation();
                  move(dragging, colId, id);
                }}
              >
                <p>{card.title}</p>
                {canWrite && (
                  <div className="row">
                    <select aria-label="Move card" value={colId} onChange={(e) => move(id, e.target.value)}>
                      {list.map(([k, c]) => (
                        <option key={k} value={k}>
                          {c.title}
                        </option>
                      ))}
                    </select>
                    <button className="link" onClick={() => cards.delete(id)}>
                      Delete
                    </button>
                  </div>
                )}
              </article>
            ))}
          {canWrite && (
            <form
              onSubmit={(e) =>
                add(e, (title) => cards.set(crypto.randomUUID(), { title, column: colId, order: Date.now() }))
              }
            >
              <input name="title" placeholder="Add a card" maxLength={300} />
            </form>
          )}
        </section>
      ))}
      {canWrite && (
        <form
          className="column"
          onSubmit={(e) => add(e, (title) => columns.set(crypto.randomUUID(), { title, order: Date.now() }))}
        >
          <input name="title" placeholder="Add a column (e.g. To do)" maxLength={80} />
        </form>
      )}
    </div>
    <Cursors peers={peers} />
    </div>
  );
}
