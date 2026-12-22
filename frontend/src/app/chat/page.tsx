"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useDialog } from "@/components/Dialog";
import AuthForm from "@/components/AuthForm";
import { useWorkspaces } from "@/components/useWorkspaces";
import { api, getToken, wsUrl, type Workspace } from "@/lib/api";
import { pauseWhenHidden } from "@/lib/idle";
import { useSession } from "@/lib/session";

type Channel = { id: string; name: string };
type Message = { id: number; channelId: string; userId: string; author: string; body: string; createdAt: string };

export default function ChatPage() {
  const { user, loading } = useSession();
  if (loading) return <main className="muted">Loading…</main>;
  if (!user) return <main className="narrow"><AuthForm /></main>;
  return <Chat />;
}

function Chat() {
  const { workspaces, current, select, error } = useWorkspaces();
  return (
    <main className="wide">
      <div className="row page-head"><h1 className="h1">Chat</h1><span className="spacer" />
        <select aria-label="Workspace" value={current?.id ?? ""} onChange={(e) => select(e.target.value)}>
          {workspaces.map((w) => (
            <option key={w.id} value={w.id}>
              {w.name}
            </option>
          ))}
        </select>
      </div>
      {error && <p className="error">{error}</p>}
      {current && <ChatRoom key={current.id} ws={current} />}
    </main>
  );
}

const merge = (a: Message[], b: Message[]) =>
  [...new Map([...a, ...b].map((m) => [m.id, m])).values()].sort((x, y) => x.id - y.id);

/** Highlights @mentions of the signed-in user's name. */
function Body({ text, name }: { text: string; name: string }) {
  const mention = `@${name.split(" ")[0]}`.toLowerCase();
  return (
    <p>
      {text.split(/(@[^\s@]+)/).map((part, i) =>
        part.toLowerCase() === mention ? <mark key={i}>{part}</mark> : <span key={i}>{part}</span>,
      )}
    </p>
  );
}

function ChatRoom({ ws }: { ws: Workspace }) {
  const { user } = useSession();
  const dialog = useDialog();
  const [channels, setChannels] = useState<Channel[]>([]);
  const [channel, setChannel] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [online, setOnline] = useState(false);
  const [error, setError] = useState("");
  const socket = useRef<WebSocket | null>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const channelRef = useRef("");
  channelRef.current = channel;
  const canWrite = ws.role !== "viewer";

  const loadChannels = useCallback(async () => {
    const list = await api<Channel[]>(`/api/workspaces/${ws.id}/channels`);
    setChannels(list);
    setChannel((c) => c || list[0]?.id || "");
  }, [ws.id]);

  const loadMessages = useCallback(async (id: string) => {
    if (!id) return;
    const list = await api<Message[]>(`/api/channels/${id}/messages`);
    if (channelRef.current === id) setMessages((m) => merge(m.filter((x) => x.channelId === id), list));
  }, []);

  useEffect(() => void loadChannels().catch((e: Error) => setError(e.message)), [loadChannels]);

  useEffect(() => {
    setMessages([]);
    loadMessages(channel).catch((e: Error) => setError(e.message));
  }, [channel, loadMessages]);

  useEffect(() => {
    let stopped = false;
    let idle = false;
    let attempts = 0;
    let retry: ReturnType<typeof setTimeout>;
    const connect = () => {
      const s = new WebSocket(`${wsUrl()}/ws/chat/${ws.id}`, ["collabspace", `token.${getToken()}`]);
      socket.current = s;
      s.onmessage = (e) => {
        const msg = JSON.parse(e.data);
        if (msg.type === "ready") {
          attempts = 0;
          setOnline(true);
          // Fetch anything sent while disconnected.
          loadMessages(channelRef.current).catch(() => {});
        } else if (msg.type === "message" && msg.channelId === channelRef.current) {
          setMessages((m) => merge(m, [msg]));
        } else if (msg.type === "error") {
          setError(msg.error);
        }
      };
      s.onclose = () => {
        if (stopped) return;
        setOnline(false);
        if (idle) return;
        retry = setTimeout(connect, Math.min(30_000, 500 * 2 ** attempts++) * (0.5 + Math.random() / 2));
      };
    };
    connect();
    const stopIdle = pauseWhenHidden(
      () => {
        idle = true;
        clearTimeout(retry);
        socket.current?.close();
      },
      () => {
        idle = false;
        attempts = 0;
        if (!socket.current || socket.current.readyState === WebSocket.CLOSED) connect();
      },
    );
    return () => {
      stopped = true;
      stopIdle();
      clearTimeout(retry);
      socket.current?.close();
    };
  }, [ws.id, loadMessages]);

  const lastId = messages.at(-1)?.id;
  useEffect(() => {
    // Braces matter: newer browsers return a value here, which React would treat as cleanup.
    bottom.current?.scrollIntoView({ block: "nearest" });
  }, [lastId]);

  const send = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const input = e.currentTarget.elements.namedItem("body") as HTMLInputElement;
    const body = input.value.trim();
    if (!body || socket.current?.readyState !== WebSocket.OPEN) return;
    setError("");
    socket.current.send(JSON.stringify({ channelId: channel, body }));
    input.value = "";
  };

  const addChannel = async () => {
    const name = await dialog.ask({ title: "New channel", label: "Channel name", confirm: "Create" });
    if (!name) return;
    try {
      const c = await api<Channel>(`/api/workspaces/${ws.id}/channels`, "POST", { name });
      await loadChannels();
      setChannel(c.id);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const older = async () => {
    const list = await api<Message[]>(`/api/channels/${channel}/messages?before=${messages[0].id}`);
    setMessages((m) => merge(list, m));
  };

  return (
    <div className="chat">
      <nav className="panel">
        {channels.map((c) => (
          <button key={c.id} className="link" aria-current={c.id === channel} onClick={() => setChannel(c.id)}>
            # {c.name}
          </button>
        ))}
        {canWrite && <button onClick={() => void addChannel()}>Add channel</button>}
      </nav>
      <section className="messages">
        <div className="scroll">
          {messages.length >= 50 && (
            <button className="link" onClick={() => void older()}>
              Load older messages
            </button>
          )}
          {messages.length === 0 && <p className="muted">No messages yet.</p>}
          {messages.map((m) => (
            <div key={m.id} className={m.userId === user!.id ? "msg mine" : "msg"}>
              <strong>{m.author.toLowerCase()}</strong>{" "}
              <span className="muted">{new Date(m.createdAt).toLocaleString()}</span>
              <Body text={m.body} name={user!.name} />
            </div>
          ))}
          <div ref={bottom} />
        </div>
        {error && <p className="error">{error}</p>}
        {canWrite ? (
          <form className="row" onSubmit={send}>
            <input name="body" placeholder={online ? "Write a message" : "Reconnecting…"} maxLength={4000} />
            <button className="primary" disabled={!online}>
              Send
            </button>
          </form>
        ) : (
          <p className="muted">You have view-only access.</p>
        )}
      </section>
    </div>
  );
}
