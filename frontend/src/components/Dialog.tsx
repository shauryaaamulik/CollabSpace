"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";

type Ask = { title: string; label?: string; initial?: string; confirm?: string; type?: string };
type Confirm = { title: string; message?: string; confirm?: string; danger?: boolean };
type Request = (Ask & { kind: "ask" }) | (Confirm & { kind: "confirm" });

type DialogApi = {
  ask: (o: Ask) => Promise<string | null>;
  confirm: (o: Confirm) => Promise<boolean>;
};

const Ctx = createContext<DialogApi | null>(null);

/** In-page replacements for window.prompt and window.confirm. */
export function DialogProvider({ children }: { children: ReactNode }) {
  const [request, setRequest] = useState<Request | null>(null);
  const resolve = useRef<(v: string | null) => void>(() => {});
  const ref = useRef<HTMLDialogElement>(null);

  const open = useCallback((r: Request) => {
    resolve.current(null);
    setRequest(r);
    return new Promise<string | null>((done) => (resolve.current = done));
  }, []);
  const api = useRef<DialogApi>({
    ask: (o) => open({ ...o, kind: "ask" }),
    confirm: async (o) => (await open({ ...o, kind: "confirm" })) !== null,
  });

  useEffect(() => {
    if (request && !ref.current?.open) ref.current?.showModal();
  }, [request]);

  const close = (value: string | null) => {
    ref.current?.close();
    setRequest(null);
    resolve.current(value);
    resolve.current = () => {};
  };

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const value = String(new FormData(e.currentTarget).get("value") ?? "").trim();
    if (request?.kind === "ask" && !value) return;
    close(value);
  };

  return (
    <Ctx.Provider value={api.current}>
      {children}
      {request && (
        <dialog ref={ref} className="dialog" onCancel={() => close(null)}>
          <form onSubmit={submit}>
            <h2>{request.title}</h2>
            {request.kind === "ask" ? (
              <label>
                {request.label ?? "Name"}
                <input name="value" autoFocus defaultValue={request.initial} type={request.type ?? "text"} />
              </label>
            ) : (
              request.message && <p className="muted">{request.message}</p>
            )}
            <div className="actions">
              <button type="button" onClick={() => close(null)}>
                Cancel
              </button>
              <button className={request.kind === "confirm" && request.danger ? "danger" : "primary"}>
                {request.confirm ?? "OK"}
              </button>
            </div>
          </form>
        </dialog>
      )}
    </Ctx.Provider>
  );
}

export function useDialog() {
  const d = useContext(Ctx);
  if (!d) throw new Error("DialogProvider missing");
  return d;
}
