"use client";

import type { Editor } from "@tiptap/react";
import { yXmlFragmentToProsemirrorJSON } from "@tiptap/y-tiptap";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import * as Y from "yjs";
import { api, type FileInfo } from "@/lib/api";
import { useDialog } from "./Dialog";

type Comment = { id: string; author: string; body: string; resolved: boolean; createdAt: string };
type Version = { id: string; label: string; author: string; createdAt: string };

const toBase64 = (bytes: Uint8Array) => {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
const fromBase64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

/** Replaces the live content with an old version, as ordinary edits that sync to everyone. */
function restore(doc: Y.Doc, old: Y.Doc, file: FileInfo, editor: Editor | null) {
  if (file.type === "doc") {
    editor?.commands.setContent(yXmlFragmentToProsemirrorJSON(old.getXmlFragment("default")));
    return;
  }
  const names = file.type === "sheet" ? ["cells", "styles"] : ["columns", "cards"];
  doc.transact(() => {
    if (file.type === "whiteboard") {
      const live = doc.getArray("shapes");
      live.delete(0, live.length);
      live.push(old.getArray("shapes").toArray());
      return;
    }
    for (const name of names) {
      const live = doc.getMap(name);
      live.clear();
      for (const [k, v] of old.getMap(name)) live.set(k, v);
    }
  });
}

type Props = { file: FileInfo; doc: Y.Doc; editor: Editor | null; canWrite: boolean; ready: boolean };

export default function SidePanel({ file, doc, editor, canWrite, ready }: Props) {
  const [comments, setComments] = useState<Comment[]>([]);
  const [versions, setVersions] = useState<Version[]>([]);
  const [error, setError] = useState("");
  const dialog = useDialog();
  const base = `/api/files/${file.id}`;

  const refresh = useCallback(async () => {
    try {
      setComments(await api<Comment[]>(`${base}/comments`));
      setVersions(await api<Version[]>(`${base}/versions`));
    } catch (e) {
      setError((e as Error).message);
    }
  }, [base]);

  useEffect(() => {
    void refresh();
    const timer = setInterval(() => document.visibilityState === "visible" && void refresh(), 30_000);
    return () => clearInterval(timer);
  }, [refresh]);

  const run = async (action: () => Promise<unknown>) => {
    setError("");
    try {
      await action();
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const saveVersion = (label: string) =>
    api(`${base}/versions`, "POST", { label, state: toBase64(Y.encodeStateAsUpdate(doc)) });

  const addComment = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const body = new FormData(form).get("body");
    void run(async () => {
      await api(`${base}/comments`, "POST", { body });
      form.reset();
    });
  };

  return (
    <aside className="panel">
      {error && <p className="error">{error}</p>}
      <h3>Comments</h3>
      {comments.length === 0 && <p className="muted">No comments yet.</p>}
      {comments.map((c) => (
        <div key={c.id} className={c.resolved ? "comment resolved" : "comment"}>
          <strong>{c.author}</strong>
          <p>{c.body}</p>
          {canWrite && (
            <button className="link" onClick={() => run(() => api(`${base}/comments/${c.id}`, "PATCH"))}>
              {c.resolved ? "Reopen" : "Resolve"}
            </button>
          )}
        </div>
      ))}
      {canWrite && (
        <form onSubmit={addComment} className="row">
          <input name="body" placeholder="Add a comment" required maxLength={2000} />
          <button>Post</button>
        </form>
      )}

      <h3>Versions</h3>
      {canWrite && (
        <button
          disabled={!ready}
          onClick={async () => {
            const label = await dialog.ask({ title: "Name this version", initial: new Date().toLocaleString(), confirm: "Save" });
            if (label) void run(() => saveVersion(label));
          }}
        >
          Save current version
        </button>
      )}
      {versions.map((v) => (
        <div key={v.id} className="comment">
          <strong>{v.label}</strong>
          <p className="muted">
            {v.author} · {new Date(v.createdAt).toLocaleString()}
          </p>
          {canWrite && (
            <button
              className="link"
              disabled={!ready}
              onClick={async () => {
                if (!(await dialog.confirm({ title: "Restore this version?", message: "The current content is saved as a version first.", confirm: "Restore" }))) return;
                void run(async () => {
                  const { state } = await api<{ state: string }>(`${base}/versions/${v.id}`);
                  await saveVersion("Before restore");
                  const old = new Y.Doc();
                  Y.applyUpdate(old, fromBase64(state));
                  restore(doc, old, file, editor);
                  old.destroy();
                });
              }}
            >
              Restore
            </button>
          )}
        </div>
      ))}
    </aside>
  );
}
