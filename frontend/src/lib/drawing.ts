/** Shapes on the whiteboard, in a fixed coordinate space so every screen agrees. */
import { safeColor } from "./presence";

export const WIDTH = 1600;
export const HEIGHT = 1000;
export const MAX_POINTS = 600;

export type Tool = "pen" | "line" | "arrow" | "rect" | "ellipse" | "text";
export type Shape = { id: string; tool: Tool; color: string; size: number; pts: number[]; text?: string };

const TOOLS = new Set<string>(["pen", "line", "arrow", "rect", "ellipse", "text"]);

/** Validates a shape received from someone else. */
export function isShape(v: unknown): v is Shape {
  const s = v as Shape;
  return (
    !!s && TOOLS.has(s.tool) && Array.isArray(s.pts) && s.pts.length >= 2 && s.pts.length <= MAX_POINTS * 2 + 2 &&
    s.pts.every(Number.isFinite) && Number.isFinite(s.size)
  );
}

export function drawShape(ctx: CanvasRenderingContext2D, s: Shape) {
  const [x0, y0] = s.pts;
  const x1 = s.pts[s.pts.length - 2];
  const y1 = s.pts[s.pts.length - 1];
  ctx.strokeStyle = ctx.fillStyle = safeColor(s.color, "#111827");
  ctx.lineWidth = Math.min(60, Math.max(1, s.size));
  ctx.lineCap = ctx.lineJoin = "round";
  ctx.beginPath();
  if (s.tool === "text") {
    ctx.font = `600 ${16 + s.size * 2}px sans-serif`;
    ctx.textBaseline = "top";
    ctx.fillText(String(s.text ?? "").slice(0, 200), x0, y0);
    return;
  }
  if (s.tool === "pen") {
    ctx.moveTo(x0, y0);
    for (let i = 2; i < s.pts.length; i += 2) ctx.lineTo(s.pts[i], s.pts[i + 1]);
    if (s.pts.length === 2) ctx.lineTo(x0 + 0.1, y0); // a single dot
  } else if (s.tool === "rect") {
    ctx.rect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0));
  } else if (s.tool === "ellipse") {
    ctx.ellipse((x0 + x1) / 2, (y0 + y1) / 2, Math.abs(x1 - x0) / 2, Math.abs(y1 - y0) / 2, 0, 0, Math.PI * 2);
  } else {
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    if (s.tool === "arrow") {
      const angle = Math.atan2(y1 - y0, x1 - x0);
      const head = 12 + s.size * 2;
      for (const side of [-0.45, 0.45]) {
        ctx.moveTo(x1, y1);
        ctx.lineTo(x1 - head * Math.cos(angle + side), y1 - head * Math.sin(angle + side));
      }
    }
  }
  ctx.stroke();
}

function segmentDistance(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax;
  const dy = by - ay;
  const t = dx || dy ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy))) : 0;
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}

/** Whether the eraser at (x, y) touches a shape. */
export function hits(s: Shape, x: number, y: number, radius = 10): boolean {
  const reach = radius + s.size / 2;
  const [x0, y0] = s.pts;
  const x1 = s.pts[s.pts.length - 2];
  const y1 = s.pts[s.pts.length - 1];
  if (s.tool === "text") {
    const h = 16 + s.size * 2;
    return x >= x0 - reach && x <= x0 + (s.text?.length ?? 1) * h * 0.6 + reach && y >= y0 - reach && y <= y0 + h + reach;
  }
  let path = s.pts;
  if (s.tool === "rect") path = [x0, y0, x1, y0, x1, y1, x0, y1, x0, y0];
  if (s.tool === "ellipse") {
    path = [];
    for (let i = 0; i <= 32; i++) {
      const a = (i / 32) * Math.PI * 2;
      path.push((x0 + x1) / 2 + ((x1 - x0) / 2) * Math.cos(a), (y0 + y1) / 2 + ((y1 - y0) / 2) * Math.sin(a));
    }
  }
  if (path.length === 2) return Math.hypot(x - x0, y - y0) <= reach;
  for (let i = 0; i + 3 < path.length; i += 2)
    if (segmentDistance(x, y, path[i], path[i + 1], path[i + 2], path[i + 3]) <= reach) return true;
  return false;
}
