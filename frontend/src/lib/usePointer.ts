"use client";

import { useEffect, useRef, type PointerEvent } from "react";
import type { Awareness } from "y-protocols/awareness";

/**
 * Shares the mouse position, in the surface's own coordinates divided by scale,
 * at most about 20 times a second.
 */
export function usePointer(awareness: Awareness, scale = 1) {
  const last = useRef(0);
  useEffect(() => () => awareness.setLocalStateField("pointer", null), [awareness]);
  return {
    onPointerMove(e: PointerEvent<HTMLElement>) {
      const now = Date.now();
      if (now - last.current < 50) return;
      last.current = now;
      const box = e.currentTarget.getBoundingClientRect();
      awareness.setLocalStateField("pointer", {
        x: Math.round((e.clientX - box.left) / scale),
        y: Math.round((e.clientY - box.top) / scale),
      });
    },
    onPointerLeave() {
      awareness.setLocalStateField("pointer", null);
    },
  };
}
