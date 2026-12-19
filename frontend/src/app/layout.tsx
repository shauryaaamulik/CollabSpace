import type { ReactNode } from "react";

export const metadata = {
  title: "CollabSpace",
  description: "Real-time collaborative editor built to survive flaky networks and concurrent edits.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
