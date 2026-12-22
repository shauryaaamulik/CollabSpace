import type { ReactNode } from "react";
import Header from "@/components/Header";
import { SessionProvider } from "@/lib/session";
import "@fontsource-variable/plus-jakarta-sans";
import { DialogProvider } from "@/components/Dialog";
import "./globals.css";

export const metadata = {
  title: "CollabSpace",
  description: "Sheets, documents, boards and chat, edited together in real time.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <head>
        {/* Runtime settings, so one build can point at any backend. */}
        <script src="/config.js" />
      </head>
      <body>
        <SessionProvider>
          <DialogProvider>
            <Header />
            {children}
          </DialogProvider>
        </SessionProvider>
      </body>
    </html>
  );
}
