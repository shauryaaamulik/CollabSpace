"use client";

import AuthForm from "@/components/AuthForm";
import Dashboard from "@/components/Dashboard";
import { useSession } from "@/lib/session";

export default function HomePage() {
  const { user, loading } = useSession();
  if (loading) return <main className="muted">Loading…</main>;
  if (user) return <Dashboard />;
  return (
    <main className="landing">
      <section>
        <h1>Work together, in one place.</h1>
        <p>Spreadsheets, documents, boards and team chat, updated live for everyone.</p>
        <ul>
          <li>Sheets with formulas and CSV export</li>
          <li>Documents that merge everyone&rsquo;s edits</li>
          <li>Kanban boards, comments and version history</li>
          <li>Channel chat for your workspace</li>
        </ul>
      </section>
      <AuthForm />
    </main>
  );
}
