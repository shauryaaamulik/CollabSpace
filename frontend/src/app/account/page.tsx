"use client";

import { useState, type FormEvent } from "react";
import AuthForm from "@/components/AuthForm";
import { api, type User } from "@/lib/api";
import { useSession } from "@/lib/session";

export default function AccountPage() {
  const { user, loading, setUser } = useSession();
  const [message, setMessage] = useState<{ ok: boolean; text: string }>();

  if (loading) return <main className="muted">Loading…</main>;
  if (!user) return <main className="narrow"><AuthForm /></main>;

  const save = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    try {
      setUser(await api<User>("/api/me", "PATCH", Object.fromEntries(new FormData(form))));
      (form.elements.namedItem("currentPassword") as HTMLInputElement).value = "";
      (form.elements.namedItem("newPassword") as HTMLInputElement).value = "";
      setMessage({ ok: true, text: "Saved." });
    } catch (err) {
      setMessage({ ok: false, text: (err as Error).message });
    }
  };

  return (
    <main className="narrow">
      <form className="box" onSubmit={save}>
        <h2>Your account</h2>
        <p className="muted">{user.email}</p>
        <label>
          Name
          <input name="name" defaultValue={user.name} required maxLength={60} />
        </label>
        <label>
          Current password (only to change it)
          <input name="currentPassword" type="password" autoComplete="current-password" />
        </label>
        <label>
          New password
          <input name="newPassword" type="password" minLength={8} autoComplete="new-password" />
        </label>
        {message && <p className={message.ok ? "muted" : "error"}>{message.text}</p>}
        <button className="primary">Save</button>
      </form>
    </main>
  );
}
