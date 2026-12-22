export type User = { id: string; email: string; name: string };
export type Role = "owner" | "editor" | "viewer";
export type Workspace = { id: string; name: string; role: Role };
export type Member = { id: string; name: string; email: string; role: Role };
export type FileType = "sheet" | "doc" | "board" | "whiteboard";
export type FileInfo = { id: string; workspaceId: string; title: string; type: FileType; updatedAt: string; role?: Role };

declare global {
  interface Window {
    __CONFIG__?: { apiUrl?: string };
  }
}

export function apiUrl(): string {
  const url = window.__CONFIG__?.apiUrl || process.env.NEXT_PUBLIC_API_URL || "http://localhost:8080";
  return url.replace(/\/$/, "");
}

export const wsUrl = () => apiUrl().replace(/^http/, "ws");

const TOKEN = "cs.token";

export function getToken(): string {
  try {
    return localStorage.getItem(TOKEN) ?? "";
  } catch {
    return "";
  }
}

export function setToken(token: string) {
  try {
    if (token) localStorage.setItem(TOKEN, token);
    else localStorage.removeItem(TOKEN);
  } catch {
    /* storage unavailable: the session lasts until reload */
  }
}

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export async function api<T = void>(path: string, method = "GET", body?: unknown): Promise<T> {
  const token = getToken();
  let res: Response;
  try {
    res = await fetch(apiUrl() + path, {
      method,
      headers: {
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, "Cannot reach the server. It may be waking up; try again in a few seconds.");
  }
  const text = await res.text();
  let data: unknown;
  try {
    data = text ? JSON.parse(text) : undefined;
  } catch {
    data = undefined;
  }
  if (!res.ok) throw new ApiError(res.status, (data as { error?: string })?.error ?? res.statusText);
  return data as T;
}

/** Removes the offline copies of files, so the next person on this computer cannot read them. */
export async function clearOfflineData() {
  try {
    for (const db of await indexedDB.databases()) {
      if (db.name?.startsWith("cs:")) indexedDB.deleteDatabase(db.name);
    }
  } catch {
    /* not supported in this browser */
  }
}
