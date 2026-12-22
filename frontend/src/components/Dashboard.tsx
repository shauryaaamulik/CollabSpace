"use client";

import { Columns3, FileText, MessageSquare, PenTool, Plus, Sheet as SheetIcon, Trash2, Pencil } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { api, type FileInfo, type FileType, type Member, type Workspace } from "@/lib/api";
import { useSession } from "@/lib/session";
import { useDialog } from "./Dialog";
import { useWorkspaces } from "./useWorkspaces";

const KINDS = [
  { type: "sheet", Icon: SheetIcon, label: "Sheet", hint: "Spreadsheet with formulas", tone: "green" },
  { type: "doc", Icon: FileText, label: "Document", hint: "Write like in Word", tone: "blue" },
  { type: "whiteboard", Icon: PenTool, label: "Whiteboard", hint: "Draw together live", tone: "pink" },
  { type: "board", Icon: Columns3, label: "Board", hint: "Kanban cards", tone: "amber" },
] as const;

export default function Dashboard() {
  const { workspaces, current, select, reload, error } = useWorkspaces();

  const dialog = useDialog();
  const createWorkspace = async () => {
    const name = await dialog.ask({ title: "New workspace", label: "Workspace name", confirm: "Create" });
    if (!name) return;
    const ws = await api<Workspace>("/api/workspaces", "POST", { name });
    select(ws.id);
    await reload(ws.id);
  };

  return (
    <main>
      <div className="row page-head">
        <h1 className="h1">Home</h1>
        <span className="spacer" />
        <select aria-label="Workspace" value={current?.id ?? ""} onChange={(e) => select(e.target.value)}>
          {workspaces.map((w) => (
            <option key={w.id} value={w.id}>
              {w.name}
            </option>
          ))}
        </select>
        <button onClick={() => void createWorkspace()}><Plus size={16} /> New workspace</button>
        <Link href="/chat" className="button">
          <MessageSquare size={16} /> Chat
        </Link>
      </div>
      {error && <p className="error">{error}</p>}
      {current && <WorkspaceView key={current.id} ws={current} onLeft={() => void reload("")} />}
    </main>
  );
}

function WorkspaceView({ ws, onLeft }: { ws: Workspace; onLeft: () => void }) {
  const { user } = useSession();
  const dialog = useDialog();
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
      const title = await dialog.ask({ title: `New ${type}`, label: "Name", initial: `Untitled ${type}`, confirm: "Create" });
      if (!title) return;
      const file = await api<FileInfo>(`/api/workspaces/${ws.id}/files`, "POST", { title, type });
      router.push(`/file?id=${file.id}`);
    });

  const rename = (f: FileInfo) =>
    run(async () => {
      const title = await dialog.ask({ title: "Rename", label: "Name", initial: f.title, confirm: "Save" });
      if (!title) return;
      await api(`/api/files/${f.id}`, "PATCH", { title });
      await refresh();
    });

  const remove = (f: FileInfo) =>
    run(async () => {
      if (!(await dialog.confirm({ title: `Delete "${f.title}"?`, message: "This cannot be undone.", confirm: "Delete", danger: true }))) return;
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
        <>
          <h2>Create</h2>
          <div className="tiles">
            {KINDS.map(({ type, Icon, label, hint, tone }) => (
              <button key={type} className="tile" onClick={() => void create(type)}>
                <span className={`icon ${tone}`}><Icon size={20} /></span>
                <strong>New {label.toLowerCase()}</strong>
                <span className="muted">{hint}</span>
              </button>
            ))}
          </div>
        </>
      )}

      <h2>Files</h2>
      {files === null && <p className="muted">Loading…</p>}
      {files?.length === 0 && <p className="empty">Nothing here yet. Create your first file above.</p>}
      <div className="files">
        {files?.map((f) => {
          const k = KINDS.find((x) => x.type === f.type)!;
          return (
            <div key={f.id} className="file">
              <Link href={`/file?id=${f.id}`} className="file-main">
                <span className={`icon ${k.tone}`}><k.Icon size={18} /></span>
                <strong>{f.title}</strong>
                <span className="muted">{k.label} · {new Date(f.updatedAt).toLocaleDateString()}</span>
              </Link>
              {canWrite && (
                <div className="file-actions">
                  <button className="ghost" aria-label={`Rename ${f.title}`} onClick={() => void rename(f)}><Pencil size={15} /></button>
                  <button className="ghost" aria-label={`Delete ${f.title}`} onClick={() => void remove(f)}><Trash2 size={15} /></button>
                </div>
              )}
            </div>
          );
        })}
      </div>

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
