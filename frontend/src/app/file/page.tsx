"use client";

import type { Editor } from "@tiptap/react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { Suspense, useCallback, useEffect, useState } from "react";
import AuthForm from "@/components/AuthForm";
import Board from "@/components/Board";
import DocEditor from "@/components/DocEditor";
import Whiteboard from "@/components/Whiteboard";
import Sheet from "@/components/Sheet";
import SidePanel from "@/components/SidePanel";
import { api, type FileInfo, type User } from "@/lib/api";
import { useCollab } from "@/lib/collab";
import { useSession } from "@/lib/session";

const STATUS = {
  connecting: "Connecting…",
  saved: "Saved",
  saving: "Saving…",
  offline: "Offline: changes are kept on this device",
  closed: "You no longer have access to this file",
  rejected: "Your last change was not accepted. Reload the page.",
};

export default function FilePage() {
  return (
    <Suspense>
      <FileLoader />
    </Suspense>
  );
}

function FileLoader() {
  const id = useSearchParams().get("id") ?? "";
  const { user, loading } = useSession();
  const [file, setFile] = useState<FileInfo>();
  const [error, setError] = useState("");

  useEffect(() => {
    setFile(undefined);
    setError("");
    if (!user) return;
    api<FileInfo>(`/api/files/${id}`).then(setFile, (e: Error) => setError(e.message));
  }, [id, user]);

  if (loading) return <main className="muted">Loading…</main>;
  if (!user) return <main className="narrow"><AuthForm /></main>;
  if (error) return <main className="error">{error}</main>;
  if (!file) return <main className="muted">Loading…</main>;
  return <FileView key={file.id} file={file} user={user} />;
}

function FileView({ file, user }: { file: FileInfo; user: User }) {
  const canWrite = file.role !== "viewer";
  const { doc, awareness, status, ready, peers } = useCollab(file.id, user, canWrite);
  const [editor, setEditor] = useState<Editor | null>(null);
  const onEditor = useCallback((e: Editor | null) => setEditor(e), []);
  const editable = canWrite && status !== "closed" && status !== "rejected";

  return (
    <main className="wide">
      <div className="row page-head">
        <Link href="/" className="back" aria-label="Back home"><ArrowLeft size={18} /></Link>
        <h1 className="h1">{file.title}</h1>
        <span className={`pill ${status}`} role="status">
          {STATUS[status]}
          {!canWrite && " · view only"}
        </span>
        <span className="spacer" />
        {peers.map((p) => (
          <span key={p.id} className="avatar" style={{ background: p.color }} title={p.name}>
            {p.name.slice(0, 1).toUpperCase()}
          </span>
        ))}
      </div>
      {doc && awareness && (
        <div className="workspace">
          <div className="content">
            {!ready && status === "connecting" && <p className="muted">Loading content…</p>}
            {file.type === "sheet" && (
              <Sheet doc={doc} awareness={awareness} canWrite={editable} title={file.title} peers={peers} />
            )}
            {file.type === "doc" && <DocEditor doc={doc} awareness={awareness} canWrite={editable} title={file.title} onEditor={onEditor} />}
            {file.type === "board" && <Board doc={doc} awareness={awareness} canWrite={editable} peers={peers} />}
            {file.type === "whiteboard" && <Whiteboard doc={doc} awareness={awareness} canWrite={editable} peers={peers} title={file.title} />}
          </div>
          <SidePanel file={file} doc={doc} editor={editor} canWrite={editable} ready={ready} />
        </div>
      )}
    </main>
  );
}
