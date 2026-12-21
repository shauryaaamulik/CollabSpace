"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { api, ApiError, clearOfflineData, getToken, setToken, type User } from "./api";

type Session = {
  user: User | null;
  loading: boolean;
  signIn: (token: string, user: User) => void;
  signOut: () => Promise<void>;
  setUser: (user: User) => void;
};

const Ctx = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    setError("");
    setLoading(true);
    if (!getToken()) return setLoading(false);
    api<User>("/api/me")
      .then(setUser)
      .catch((e: ApiError) => {
        if (e.status === 401) setToken("");
        else setError(e.message);
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(load, [load]);

  const signIn = useCallback((token: string, u: User) => {
    setToken(token);
    setUser(u);
  }, []);

  const signOut = useCallback(async () => {
    await api("/api/auth/logout", "POST").catch(() => {});
    setToken("");
    await clearOfflineData();
    setUser(null);
  }, []);

  if (error) {
    return (
      <main className="narrow">
        <p className="error">{error}</p>
        <button onClick={load}>Retry</button>
      </main>
    );
  }
  return <Ctx.Provider value={{ user, loading, signIn, signOut, setUser }}>{children}</Ctx.Provider>;
}

export function useSession() {
  const s = useContext(Ctx);
  if (!s) throw new Error("SessionProvider missing");
  return s;
}
