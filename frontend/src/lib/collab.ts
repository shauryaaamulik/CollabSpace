"use client";

import { useEffect, useState } from "react";
import { IndexeddbPersistence } from "y-indexeddb";
import { applyAwarenessUpdate, Awareness, encodeAwarenessUpdate, removeAwarenessStates } from "y-protocols/awareness";
import * as Y from "yjs";
import { api, ApiError, getToken, wsUrl, type User } from "./api";
import { pauseWhenHidden } from "./idle";
import { colorFor, freeColor, readPeers, type Peer } from "./presence";

const UPDATE = 0;
const AWARENESS = 1;
const SNAPSHOT = 2;
const REMOTE = Symbol("remote");

export type Status = "connecting" | "saved" | "saving" | "offline" | "closed" | "rejected";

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
  const [session, setSession] = useState<{ doc: Y.Doc; awareness: Awareness } | null>(null);
  const [status, setStatus] = useState<Status>("connecting");
  const [ready, setReady] = useState(false);
  const [peers, setPeers] = useState<Peer[]>([]);

  useEffect(() => {
    const ydoc = new Y.Doc();
    const local = new IndexeddbPersistence(`cs:${user.id}:${fileId}`, ydoc);
    const awareness = new Awareness(ydoc);
    awareness.setLocalStateField("user", { name: user.name.toLowerCase(), color: colorFor(ydoc.clientID) });
    let ws: WebSocket | null = null;
    let shadow: Y.Doc | null = null; // what the server has, built during the initial load
    let stopped = false;
    let idle = false;
    let pending = 0;
    let attempts = 0;
    let retry: ReturnType<typeof setTimeout>;

    const open = () => ws?.readyState === WebSocket.OPEN && !shadow;
    const announce = () => {
      if (ws?.readyState !== WebSocket.OPEN) return;
      ws.send(frame(AWARENESS, encodeAwarenessUpdate(awareness, [ydoc.clientID])));
    };
    const dropOthers = () =>
      removeAwarenessStates(awareness, [...awareness.getStates().keys()].filter((id) => id !== ydoc.clientID), REMOTE);

    awareness.on("update", ({ added }: { added: number[] }, origin: unknown) => {
      if (origin !== REMOTE) return announce();
      if (added.length) announce(); // introduce ourselves to newcomers
    });
    awareness.on("change", () => {
      const color = freeColor(awareness.getStates(), ydoc.clientID);
      if (color) awareness.setLocalStateField("user", { ...awareness.getLocalState()?.user, color });
      setPeers(readPeers(awareness.getStates(), ydoc.clientID));
    });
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
          applyAwarenessUpdate(awareness, body, REMOTE);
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
        announce();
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
        dropOthers();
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

    setSession({ doc: ydoc, awareness });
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
      removeAwarenessStates(awareness, [ydoc.clientID], "leave"); // tells the others
      awareness.destroy();
      clearTimeout(retry);
      ws?.close();
      shadow?.destroy();
      void local.destroy();
      ydoc.destroy();
    };
  }, [fileId, user.id, user.name, canWrite]);

  return { doc: session?.doc ?? null, awareness: session?.awareness ?? null, status, ready, peers };
}
