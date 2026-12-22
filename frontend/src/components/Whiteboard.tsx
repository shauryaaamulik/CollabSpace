"use client";

import { ArrowUpRight, Circle, Download, Eraser, Minus, Pencil, Redo2, Square, Trash2, Type, Undo2 } from "lucide-react";
import { useEffect, useMemo, useReducer, useRef, useState, type PointerEvent } from "react";
import type { Awareness } from "y-protocols/awareness";
import * as Y from "yjs";
import { drawShape, HEIGHT, hits, isShape, MAX_POINTS, WIDTH, type Shape, type Tool } from "@/lib/drawing";
import type { Peer } from "@/lib/presence";
import Cursors from "./Cursors";
import { useDialog } from "./Dialog";

const LOCAL = "local-draw";
const INK = ["#111827", "#ef4444", "#f97316", "#eab308", "#22c55e", "#06b6d4", "#3b82f6", "#8b5cf6", "#ec4899", "#ffffff"];
const TOOLS: [Tool | "eraser", string, typeof Pencil][] = [
  ["pen", "Pen", Pencil],
  ["eraser", "Eraser", Eraser],
  ["line", "Line", Minus],
  ["arrow", "Arrow", ArrowUpRight],
  ["rect", "Rectangle", Square],
  ["ellipse", "Ellipse", Circle],
  ["text", "Text", Type],
];

type Props = { doc: Y.Doc; awareness: Awareness; canWrite: boolean; peers: Peer[]; title: string };

export default function Whiteboard({ doc, awareness, canWrite, peers, title }: Props) {
  const shapes = useMemo(() => doc.getArray<Shape>("shapes"), [doc]);
  const [version, bump] = useReducer((n: number) => n + 1, 0);
  const [tool, setTool] = useState<Tool | "eraser">("pen");
  const [color, setColor] = useState(INK[0]);
  const [size, setSize] = useState(4);
  const [scale, setScale] = useState(0.5);
  const canvas = useRef<HTMLCanvasElement>(null);
  const holder = useRef<HTMLDivElement>(null);
  const drawing = useRef<Shape | null>(null);
  const erasing = useRef(false);
  const sent = useRef(0);
  const undo = useRef<Y.UndoManager | null>(null);
  const dialog = useDialog();

  useEffect(() => {
    shapes.observe(bump);
    undo.current = new Y.UndoManager(shapes, { trackedOrigins: new Set([LOCAL]) });
    bump();
    return () => {
      shapes.unobserve(bump);
      undo.current?.destroy();
    };
  }, [shapes]);

  useEffect(() => {
    const el = holder.current!;
    const observer = new ResizeObserver(() => setScale(el.clientWidth / WIDTH));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const paint = () => {
    const el = canvas.current;
    const ctx = el?.getContext("2d");
    if (!el || !ctx) return;
    const ratio = scale * window.devicePixelRatio;
    const w = Math.round(WIDTH * ratio);
    if (el.width !== w) {
      el.width = w;
      el.height = Math.round(HEIGHT * ratio);
    }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    for (const s of shapes) if (isShape(s)) drawShape(ctx, s);
    for (const p of peers) if (isShape(p.draft)) drawShape(ctx, p.draft);
    if (drawing.current) drawShape(ctx, drawing.current);
  };
  useEffect(paint, [shapes, version, peers, scale]);

  const at = (e: PointerEvent): [number, number] => {
    const box = canvas.current!.getBoundingClientRect();
    return [Math.round((e.clientX - box.left) / scale), Math.round((e.clientY - box.top) / scale)];
  };

  const share = (force = false) => {
    const now = Date.now();
    if (!force && now - sent.current < 50) return;
    sent.current = now;
    awareness.setLocalStateField("draft", drawing.current && { ...drawing.current, pts: [...drawing.current.pts] });
  };

  const commit = () => {
    const shape = drawing.current;
    drawing.current = null;
    if (shape) doc.transact(() => shapes.push([shape]), LOCAL);
    share(true);
  };

  const erase = (x: number, y: number) => {
    doc.transact(() => {
      for (let i = shapes.length - 1; i >= 0; i--) {
        const s = shapes.get(i);
        if (isShape(s) && hits(s, x, y)) shapes.delete(i);
      }
    }, LOCAL);
  };

  const down = async (e: PointerEvent) => {
    if (!canWrite || e.button !== 0) return;
    const [x, y] = at(e);
    if (tool === "eraser") {
      erasing.current = true;
      e.currentTarget.setPointerCapture(e.pointerId);
      return erase(x, y);
    }
    if (tool === "text") {
      const text = await dialog.ask({ title: "Add text", label: "Text", confirm: "Add" });
      if (text) doc.transact(() => shapes.push([{ id: crypto.randomUUID(), tool, color, size, pts: [x, y], text }]), LOCAL);
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    drawing.current = { id: crypto.randomUUID(), tool, color, size, pts: [x, y] };
    paint();
    share(true);
  };

  const move = (e: PointerEvent) => {
    const [x, y] = at(e);
    if (erasing.current) return erase(x, y);
    const shape = drawing.current;
    if (!shape) return;
    if (shape.tool === "pen") {
      shape.pts.push(x, y);
      if (shape.pts.length >= MAX_POINTS * 2) {
        // Very long strokes are stored in pieces.
        commit();
        drawing.current = { ...shape, id: crypto.randomUUID(), pts: [x, y] };
      }
    } else {
      shape.pts = [shape.pts[0], shape.pts[1], x, y];
    }
    paint();
    share();
  };

  const up = () => {
    erasing.current = false;
    if (drawing.current) commit();
  };

  // The cursor position is shared from the wrapper, in board coordinates.
  const last = useRef(0);
  const point = (e: PointerEvent) => {
    if (Date.now() - last.current < 50) return;
    last.current = Date.now();
    const [x, y] = at(e);
    awareness.setLocalStateField("pointer", { x, y });
  };

  const clear = async () => {
    if (await dialog.confirm({ title: "Clear the whole board?", confirm: "Clear", danger: true }))
      doc.transact(() => shapes.delete(0, shapes.length), LOCAL);
  };

  const download = () => {
    const a = document.createElement("a");
    a.href = canvas.current!.toDataURL("image/png");
    a.download = `${title}.png`;
    a.click();
  };

  return (
    <div className="whiteboard">
      <div className="toolbar">
        {canWrite && (
          <>
            {TOOLS.map(([id, label, Icon]) => (
              <button key={id} className="tool" title={label} aria-label={label} aria-pressed={tool === id} onClick={() => setTool(id)}>
                <Icon size={17} />
              </button>
            ))}
            <span className="divider" />
            {INK.map((c) => (
              <button
                key={c}
                className="swatch"
                style={{ background: c }}
                aria-label={`Colour ${c}`}
                aria-pressed={color === c}
                onClick={() => setColor(c)}
              />
            ))}
            <input type="color" aria-label="Custom colour" value={color} onChange={(e) => setColor(e.target.value)} />
            <span className="divider" />
            <input type="range" aria-label="Brush size" min={1} max={30} value={size} onChange={(e) => setSize(Number(e.target.value))} />
            <span className="divider" />
            <button className="tool" title="Undo" aria-label="Undo" onClick={() => undo.current?.undo()}>
              <Undo2 size={17} />
            </button>
            <button className="tool" title="Redo" aria-label="Redo" onClick={() => undo.current?.redo()}>
              <Redo2 size={17} />
            </button>
            <button className="tool" title="Clear board" aria-label="Clear board" onClick={() => void clear()}>
              <Trash2 size={17} />
            </button>
          </>
        )}
        <button className="tool" title="Download PNG" aria-label="Download PNG" onClick={download}>
          <Download size={17} />
        </button>
      </div>
      <div
        className="canvas-holder"
        ref={holder}
        onPointerMove={point}
        onPointerLeave={() => awareness.setLocalStateField("pointer", null)}
      >
        <canvas
          ref={canvas}
          data-testid="whiteboard"
          data-shapes={shapes.length}
          style={{ cursor: canWrite ? "crosshair" : "default" }}
          onPointerDown={(e) => void down(e)}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
        />
        <Cursors peers={peers} scale={scale} />
      </div>
    </div>
  );
}
