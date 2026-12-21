"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { api, type FileInfo, type FileType, type Member, type Workspace } from "@/lib/api";
import { useSession } from "@/lib/session";
import { useWorkspaces } from "./useWorkspaces";

const KINDS: { type: FileType; icon: string; label: string; hint: string }[] = [
  { type: "sheet", icon: "▦", label: "New sheet", hint: "Spreadsheet with formulas" },
  { type: "doc", icon: "¶", label: "New document", hint: "Write together" },
  { type: "board", icon: "▥", label: "New board", hint: "Kanban cards" },
];

export default function Dashboard() {
  const { workspaces, current, select, reload, error } = useWorkspaces();

  const createWorkspace = async () => {
    const name = prompt("Workspace name");
    if (!name) return;
    const ws = await api<Workspace>("/api/workspaces", "POST", { name });
    select(ws.id);
    await reload(ws.id);
  };

  return (
    <main>
      <div className="row">
        <select aria-label="Workspace" value={current?.id ?? ""} onChange={(e) => select(e.target.value)}>
          {workspaces.map((w) => (
            <option key={w.id} value={w.id}>
              {w.name}
            </option>
          ))}
        </select>
        <button onClick={() => void createWorkspace()}>New workspace</button>
        <Link href="/chat" className="button">
          Open chat
        </Link>
      </div>
      {error && <p className="error">{error}</p>}
      {current && <WorkspaceView key={current.id} ws={current} onLeft={() => void reload("")} />}
    </main>
  );
}

function WorkspaceView({ ws, onLeft }: { ws: Workspace; onLeft: () => void }) {
  const { user } = useSession();
  const router = useRouter();
  const [files, setFiles] = useState<FileInfo[] | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [error, setError] = useState("");
  const canWrite = ws.role !== "viewer";

  const refresh = useCallback(async () => {
    setFiles(await api<FileInfo[]>(`/api/workspaces/${ws.id}/files`));
    setMembers(await api<Member[]>(`/api/workspaces/${ws.id}/members`));
  }, [ws.id]);

  const run = async (action: () => Promise<unknown>) => {
    setError("");
    try {
      await action();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  useEffect(() => void run(refresh), [refresh]);

  const create = (type: FileType) =>
    run(async () => {
      const title = prompt("Name", `Untitled ${type}`);
      if (!title) return;
      const file = await api<FileInfo>(`/api/workspaces/${ws.id}/files`, "POST", { title, type });
      router.push(`/file?id=${file.id}`);
    });

  const rename = (f: FileInfo) =>
    run(async () => {
      const title = prompt("Rename", f.title);
      if (!title) return;
      await api(`/api/files/${f.id}`, "PATCH", { title });
      await refresh();
    });

  const remove = (f: FileInfo) =>
    run(async () => {
      if (!confirm(`Delete "${f.title}"? This cannot be undone.`)) return;
      await api(`/api/files/${f.id}`, "DELETE");
      await refresh();
    });

  const invite = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const body = Object.fromEntries(new FormData(form));
    void run(async () => {
      await api(`/api/workspaces/${ws.id}/members`, "POST", body);
      form.reset();
      await refresh();
    });
  };

  return (
    <>
      {error && <p className="error">{error}</p>}
      {canWrite && (
        <div className="tiles">
          {KINDS.map((k) => (
            <button key={k.type} className="tile" onClick={() => void create(k.type)}>
              <span className="icon">{k.icon}</span>
              <strong>{k.label}</strong>
              <span className="muted">{k.hint}</span>
            </button>
          ))}
        </div>
      )}

      <h2>Files</h2>
      {files === null && <p className="muted">Loading…</p>}
      {files?.length === 0 && <p className="muted">Nothing here yet.</p>}
      <ul className="list">
        {files?.map((f) => (
          <li key={f.id}>
            <span className="icon">{KINDS.find((k) => k.type === f.type)?.icon}</span>
            <Link href={`/file?id=${f.id}`}>{f.title}</Link>
            <span className="muted">{new Date(f.updatedAt).toLocaleString()}</span>
            {canWrite && (
              <>
                <button className="link" onClick={() => void rename(f)}>
                  Rename
                </button>
                <button className="link" onClick={() => void remove(f)}>
                  Delete
                </button>
              </>
            )}
          </li>
        ))}
      </ul>

      <h2>People</h2>
      <ul className="list">
        {members.map((m) => (
          <li key={m.id}>
            <span>{m.name}</span>
            <span className="muted">
              {m.email} · {m.role}
            </span>
            {m.role !== "owner" && (ws.role === "owner" || m.id === user?.id) && (
              <button
                className="link"
                onClick={() =>
                  void run(async () => {
                    await api(`/api/workspaces/${ws.id}/members/${m.id}`, "DELETE");
                    if (m.id === user?.id) onLeft();
                    else await refresh();
                  })
                }
              >
                {m.id === user?.id ? "Leave" : "Remove"}
              </button>
            )}
          </li>
        ))}
      </ul>
      {ws.role === "owner" && (
        <form className="row" onSubmit={invite}>
          <input name="email" type="email" placeholder="Email of an existing account" required />
          <select name="role" aria-label="Role">
            <option value="editor">Can edit</option>
            <option value="viewer">Can view</option>
          </select>
          <button>Add person</button>
        </form>
      )}
    </>
  );
}
