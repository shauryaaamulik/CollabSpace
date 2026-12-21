"use client";

import Link from "next/link";
import { useSession } from "@/lib/session";

export default function Header() {
  const { user, signOut } = useSession();
  return (
    <header className="topbar">
      <Link href="/" className="brand">
        CollabSpace
      </Link>
      {user && (
        <nav>
          <Link href="/">Home</Link>
          <Link href="/chat">Chat</Link>
          <Link href="/account">{user.name}</Link>
          <button className="link" onClick={() => void signOut()}>
            Sign out
          </button>
        </nav>
      )}
    </header>
  );
}
