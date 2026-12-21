"use client";

import { useState, type FormEvent } from "react";
import { api, type User } from "@/lib/api";
import { useSession } from "@/lib/session";

export default function AuthForm() {
  const { signIn } = useSession();
  const [mode, setMode] = useState<"register" | "login">("register");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const body = Object.fromEntries(new FormData(e.currentTarget));
      const res = await api<{ token: string; user: User }>(`/api/auth/${mode}`, "POST", body);
      signIn(res.token, res.user);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="box" onSubmit={submit}>
      <h2>{mode === "register" ? "Create your account" : "Sign in"}</h2>
      {mode === "register" && (
        <label>
          Name
          <input name="name" required maxLength={60} autoComplete="name" />
        </label>
      )}
      <label>
        Email
        <input name="email" type="email" required autoComplete="email" />
      </label>
      <label>
        Password
        <input
          name="password"
          type="password"
          required
          minLength={8}
          autoComplete={mode === "register" ? "new-password" : "current-password"}
        />
      </label>
      {error && <p className="error">{error}</p>}
      <button className="primary" disabled={busy}>
        {busy ? "Please wait…" : mode === "register" ? "Create account" : "Sign in"}
      </button>
      <button type="button" className="link" onClick={() => setMode(mode === "register" ? "login" : "register")}>
        {mode === "register" ? "I already have an account" : "Create a new account"}
      </button>
    </form>
  );
}
