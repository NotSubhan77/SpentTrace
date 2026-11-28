import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "SpendTrace — Universal Finance",
  description: "Liquid Glass personal & business finance desktop app built with Next.js, React, Electron & SQLite",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="antialiased selection:bg-slate-500/30 overflow-hidden">
        {children}
      </body>
    </html>
  );
}
