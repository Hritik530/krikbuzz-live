import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";
import { Providers } from "@/components/Providers";
import { Navbar } from "@/components/Navbar";
import { LiveMatchStrip } from "@/components/LiveMatchStrip";

export const metadata: Metadata = {
  title: "Krikbuzz Live — Live Cricket Scores, Schedules & News",
  description:
    "Live cricket scores, ball-by-ball updates, verified scorecards, latest real cricket news, fan predictions, moderated chat, and strictly grounded Ask the Match AI.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen flex flex-col font-sans bg-surface-page text-ink-primary">
        <Providers>
          <Navbar />
          <LiveMatchStrip />
          <main className="flex-1 mx-auto w-full max-w-[1200px] px-3 sm:px-4 py-4 sm:py-5">
            {children}
          </main>
          <footer className="border-t border-line bg-charcoal text-neutral-300 mt-8">
            <div className="mx-auto max-w-[1200px] px-4 py-8 grid grid-cols-1 sm:grid-cols-3 gap-6 text-xs">
              <div>
                <div className="flex items-center gap-2 text-white font-bold text-base mb-2">
                  <span className="inline-flex h-6 w-6 items-center justify-center rounded bg-brand text-white text-xs font-extrabold">
                    K
                  </span>
                  Krikbuzz Live
                </div>
                <p className="text-neutral-400 leading-relaxed">
                  Verified cricket match centre with real-time scorecards, latest real cricket news, fan predictions, and strictly grounded match AI.
                </p>
              </div>
              <div>
                <div className="text-white font-semibold uppercase tracking-wider mb-2 text-[11px]">
                  Explore
                </div>
                <ul className="space-y-1.5 text-neutral-400">
                  <li><Link href="/" className="hover:text-white transition">Live Scores</Link></li>
                  <li><Link href="/schedule" className="hover:text-white transition">Schedule</Link></li>
                  <li><Link href="/archives" className="hover:text-white transition">Archives</Link></li>
                  <li><Link href="/news" className="hover:text-white transition">Cricket News</Link></li>
                  <li><Link href="/series" className="hover:text-white transition">Series</Link></li>
                  <li><Link href="/teams" className="hover:text-white transition">Teams</Link></li>
                </ul>
              </div>
              <div>
                <div className="text-white font-semibold uppercase tracking-wider mb-2 text-[11px]">
                  Data Integrity
                </div>
                <p className="text-neutral-400 leading-relaxed">
                  All match scores come strictly from the configured cricket data provider. All news stories link directly to their original publishers. No fictional scores or fake news are ever generated.
                </p>
              </div>
            </div>
            <div className="border-t border-charcoal-border py-3 text-center text-[11px] text-neutral-500">
              © {new Date().getFullYear()} Krikbuzz Live. Original platform — verified provider data only.
            </div>
          </footer>
        </Providers>
      </body>
    </html>
  );
}
