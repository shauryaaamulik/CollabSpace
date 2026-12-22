"use client";

import { LayoutGrid, LogOut, MessageSquare, UserRound } from "lucide-react";
import Link from "next/link";
import { useSession } from "@/lib/session";

export default function Header() {
  const { user, signOut } = useSession();
  return (
    <header className="topbar">
      <Link href="/" className="brand">
        <span className="logo" aria-hidden>
          <LayoutGrid size={16} />
        </span>
        CollabSpace
      </Link>
      {user && (
        <nav aria-label="Main">
          <Link href="/"><LayoutGrid size={16} /> <span>Home</span></Link>
          <Link href="/chat"><MessageSquare size={16} /> <span>Chat</span></Link>
          <Link href="/account"><UserRound size={16} /> <span>{user.name}</span></Link>
          <button className="ghost" onClick={() => void signOut()} aria-label="Sign out">
            <LogOut size={16} /> <span>Sign out</span>
          </button>
        </nav>
      )}
    </header>
  );
}
