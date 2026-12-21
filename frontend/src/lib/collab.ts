"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { IndexeddbPersistence } from "y-indexeddb";
import * as Y from "yjs";
import { api, ApiError, getToken, wsUrl, type User } from "./api";
import { pauseWhenHidden } from "./idle";

const UPDATE = 0;
const AWARENESS = 1;
const SNAPSHOT = 2;
const REMOTE = Symbol("remote");

export type Peer = { id: number; name: string; color: string; cursor?: string; seen: number };
export type Status = "connecting" | "saved" | "saving" | "offline" | "closed" | "rejected";

const COLORS = ["#2563eb", "#db2777", "#059669", "#d97706", "#7c3aed", "#dc2626"];

const frame = (type: number, body: Uint8Array) => {
  const out = new Uint8Array(body.length + 1);
  out[0] = type;
  out.set(body, 1);
  return out;
};

/**
 * Keeps a Y.Doc in step with the server. Edits are also written to IndexedDB, so
 * changes made while disconnected are sent after reconnecting.
 */
export function useCollab(fileId: string, user: User, canWrite: boolean) {
  const [doc, setDoc] = useState<Y.Doc | null>(null);
  const [status, setStatus] = useState<Status>("connecting");
  const [ready, setReady] = useState(false);
  const [peers, setPeers] = useState<Peer[]>([]);
  const sendPresence = useRef<(cursor?: string) => void>(() => {});

  useEffect(() => {
    const ydoc = new Y.Doc();
    const local = new IndexeddbPersistence(`cs:${user.id}:${fileId}`, ydoc);
    const others = new Map<number, Peer>();
    let ws: WebSocket | null = null;
    let shadow: Y.Doc | null = null; // what the server has, built during the initial load
    let stopped = false;
    let idle = false;
    let pending = 0;
    let attempts = 0;
    let retry: ReturnType<typeof setTimeout>;
    let cursor: string | undefined;

    const publishPeers = () => setPeers([...others.values()]);
    const open = () => ws?.readyState === WebSocket.OPEN && !shadow;
    const presence = (gone = false) => {
      if (ws?.readyState !== WebSocket.OPEN) return;
      const me = { id: ydoc.clientID, name: user.name, color: COLORS[ydoc.clientID % COLORS.length], cursor, gone };
      ws.send(frame(AWARENESS, new TextEncoder().encode(JSON.stringify(me))));
    };
    sendPresence.current = (c) => {
      cursor = c;
      presence();
    };
    const push = (update: Uint8Array) => {
      pending++;
      setStatus("saving");
      ws!.send(frame(UPDATE, update));
    };

    ydoc.on("update", (update: Uint8Array, origin: unknown) => {
      if (origin !== REMOTE && canWrite && open()) push(update);
    });

    function onBinary(data: Uint8Array) {
      const body = data.subarray(1);
      if (data[0] === UPDATE) {
        if (shadow) Y.applyUpdate(shadow, body);
        Y.applyUpdate(ydoc, body, REMOTE);
      } else if (data[0] === AWARENESS) {
        try {
          const p = JSON.parse(new TextDecoder().decode(body));
          const isNew = !others.has(p.id);
          if (p.gone) others.delete(p.id);
          else others.set(p.id, { ...p, seen: Date.now() });
          publishPeers();
          if (isNew && !p.gone) presence(); // introduce ourselves to newcomers
        } catch {
          /* ignore malformed presence */
        }
      }
    }

    function onControl(msg: { type: string; upTo?: number }) {
      if (msg.type === "synced" && shadow) {
        // Send anything written offline that the server has not seen.
        if (canWrite) {
          const server = Y.snapshot(shadow);
          const diff = Y.encodeStateAsUpdate(ydoc, Y.encodeStateVector(shadow));
          Y.applyUpdate(shadow, diff);
          const changed = !Y.equalSnapshots(Y.snapshot(shadow), server);
          shadow.destroy();
          shadow = null;
          if (changed) push(diff);
          else setStatus("saved");
        } else {
          shadow.destroy();
          shadow = null;
          setStatus("saved");
        }
        attempts = 0;
        setReady(true);
        presence();
      } else if (msg.type === "ack") {
        pending = Math.max(0, pending - 1);
        if (pending === 0) setStatus("saved");
      } else if (msg.type === "compact" && msg.upTo) {
        const state = Y.encodeStateAsUpdate(ydoc);
        if (state.length > 3_900_000) return;
        const body = new Uint8Array(8 + state.length);
        new DataView(body.buffer).setBigUint64(0, BigInt(msg.upTo));
        body.set(state, 8);
        ws?.send(frame(SNAPSHOT, body));
      }
    }

    function connect() {
      if (stopped || idle) return;
      shadow = new Y.Doc();
      pending = 0;
      ws = new WebSocket(`${wsUrl()}/ws/docs/${fileId}`, ["collabspace", `token.${getToken()}`]);
      ws.binaryType = "arraybuffer";
      ws.onmessage = (e) => {
        if (typeof e.data !== "string") return onBinary(new Uint8Array(e.data));
        onControl(JSON.parse(e.data));
      };
      ws.onclose = (event) => {
        if (stopped) return;
        shadow?.destroy();
        shadow = null;
        others.clear();
        publishPeers();
        // The server refused what we sent (now view-only, or too large), so
        // retrying would fail the same way. Reloading picks up the current role.
        if (event.code === 1008 || event.code === 1009) return setStatus("rejected");
        setStatus("offline");
        if (idle) return; // resumed when the tab is shown again
        const delay = Math.min(30_000, 500 * 2 ** attempts++) * (0.5 + Math.random() / 2);
        retry = setTimeout(async () => {
          try {
            await api(`/api/files/${fileId}`);
          } catch (e) {
            // Signed out, removed from the workspace, or the file was deleted.
            if (e instanceof ApiError && [401, 403, 404].includes(e.status)) return setStatus("closed");
          }
          connect();
        }, delay);
      };
    }

    const heartbeat = setInterval(() => {
      presence();
      for (const [id, p] of others) if (Date.now() - p.seen > 35_000) others.delete(id);
      publishPeers();
    }, 15_000);

    setDoc(ydoc);
    setReady(false);
    let stopIdle = () => {};
    local.whenSynced.then(() => {
      if (stopped) return;
      connect();
      stopIdle = pauseWhenHidden(
        () => {
          idle = true;
          clearTimeout(retry);
          ws?.close();
        },
        () => {
          idle = false;
          attempts = 0;
          // A socket that is still closing reconnects from its onclose handler.
          if (!ws || ws.readyState === WebSocket.CLOSED) connect();
        },
      );
    });

    return () => {
      stopped = true;
      stopIdle();
      presence(true);
      clearInterval(heartbeat);
      clearTimeout(retry);
      ws?.close();
      shadow?.destroy();
      void local.destroy();
      ydoc.destroy();
    };
  }, [fileId, user.id, user.name, canWrite]);

  const setCursor = useCallback((c?: string) => sendPresence.current(c), []);
  return { doc, status, ready, peers, setCursor };
}
