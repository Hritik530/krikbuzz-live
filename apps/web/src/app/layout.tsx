import type { Metadata } from "next";
import "./globals.css";
import { Providers } from "@/components/Providers";
import { Navbar } from "@/components/Navbar";

export const metadata: Metadata = {
  title: "Krikbuzz Live — Verified Real-Time Cricket Match Centre",
  description:
    "Live cricket scores, ball-by-ball updates, verified scorecards, fan predictions, moderated chat, and strictly grounded Ask the Match AI.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen flex flex-col">
        <Providers>
          <Navbar />
          <main className="flex-1 mx-auto w-full max-w-6xl px-4 py-6">{children}</main>
          <footer className="border-t border-pitch-800 bg-pitch-900/60 py-4 text-center text-xs text-slate-400">
            Krikbuzz Live — Verified provider data only. No simulated scores are ever presented as live matches.
          </footer>
        </Providers>
      </body>
    </html>
  );
}
