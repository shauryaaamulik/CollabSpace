"use client";

import { Columns3, FileText, MessageSquare, PenTool, Sheet as SheetIcon, Users } from "lucide-react";
import AuthForm from "@/components/AuthForm";
import Dashboard from "@/components/Dashboard";
import { useSession } from "@/lib/session";

const FEATURES = [
  [SheetIcon, "Sheets", "Formulas, colours and CSV export"],
  [FileText, "Documents", "Fonts, tables, lists and Word export"],
  [PenTool, "Whiteboard", "Draw together with live cursors"],
  [Columns3, "Boards", "Drag cards between columns"],
  [MessageSquare, "Chat", "Channels with @mentions"],
  [Users, "Live presence", "See who is here, and where"],
] as const;

export default function HomePage() {
  const { user, loading } = useSession();
  if (loading) return <main className="muted">Loading…</main>;
  if (user) return <Dashboard />;
  return (
    <main className="landing">
      <section>
        <span className="eyebrow">Real-time workspace</span>
        <h1>Work together, <em>live.</em></h1>
        <p className="lead">Spreadsheets, documents, whiteboards and team chat. Everyone sees every change the moment it happens.</p>
        <ul className="features">
          {FEATURES.map(([Icon, title, text]) => (
            <li key={title}>
              <Icon size={18} />
              <div><strong>{title}</strong><span>{text}</span></div>
            </li>
          ))}
        </ul>
      </section>
      <AuthForm />
    </main>
  );
}
