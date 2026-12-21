"use client";

import { useCallback, useEffect, useState } from "react";
import { api, type Workspace } from "@/lib/api";

const KEY = "cs.workspace";

/** The user's workspaces and the one currently selected. */
export function useWorkspaces() {
  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [selected, setSelected] = useState("");
  const [error, setError] = useState("");

  const reload = useCallback(async (select?: string) => {
    try {
      const list = await api<Workspace[]>("/api/workspaces");
      let wanted = select;
      try {
        wanted ??= localStorage.getItem(KEY) ?? "";
      } catch {
        /* storage unavailable */
      }
      setWorkspaces(list);
      setSelected(list.find((w) => w.id === wanted)?.id ?? list[0]?.id ?? "");
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => void reload(), [reload]);

  const select = (id: string) => {
    setSelected(id);
    try {
      localStorage.setItem(KEY, id);
    } catch {
      /* storage unavailable */
    }
  };

  return { workspaces, current: workspaces.find((w) => w.id === selected), select, reload, error };
}
