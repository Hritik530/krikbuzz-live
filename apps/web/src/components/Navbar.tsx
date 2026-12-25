"use client";

import Link from "next/link";
import { Activity, LogOut, ShieldCheck, User as UserIcon } from "lucide-react";
import { useAuthStore } from "@/store/authStore";

export function Navbar() {
  const { user, clearSession } = useAuthStore();

  return (
    <header className="sticky top-0 z-40 border-b border-pitch-800 bg-pitch-950/90 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4">
        <Link href="/" className="flex items-center gap-2.5 group" aria-label="Krikbuzz Live Home">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-turf-500/15 border border-turf-500/40 text-turf-400">
            <Activity className="h-5 w-5" />
          </div>
          <div className="leading-tight">
            <div className="text-base font-bold tracking-tight text-white">
              Krikbuzz <span className="text-turf-400">Live</span>
            </div>
            <div className="text-[10px] uppercase tracking-widest text-slate-400">
              Verified Match Centre
            </div>
          </div>
        </Link>

        <nav className="flex items-center gap-3" aria-label="Main navigation">
          <Link
            href="/"
            className="rounded-lg px-3 py-1.5 text-sm font-medium text-slate-300 hover:bg-pitch-800 hover:text-white transition"
          >
            Matches
          </Link>

          {user ? (
            <div className="flex items-center gap-2">
              <div className="hidden sm:flex items-center gap-1.5 rounded-lg border border-pitch-700 bg-pitch-900 px-2.5 py-1 text-xs text-slate-200">
                {user.role === "ADMIN" ? (
                  <ShieldCheck className="h-3.5 w-3.5 text-amber-400" />
                ) : (
                  <UserIcon className="h-3.5 w-3.5 text-turf-400" />
                )}
                <span>{user.name}</span>
                {user.role === "ADMIN" && (
                  <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300">
                    ADMIN
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={clearSession}
                className="flex items-center gap-1 rounded-lg border border-pitch-700 bg-pitch-900 px-2.5 py-1.5 text-xs font-medium text-slate-300 hover:bg-pitch-800 hover:text-white transition"
                aria-label="Log out"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Logout</span>
              </button>
            </div>
          ) : (
            <Link
              href="/auth"
              className="rounded-lg bg-turf-600 px-3.5 py-1.5 text-sm font-semibold text-white hover:bg-turf-500 transition"
            >
              Sign In
            </Link>
          )}
        </nav>
      </div>
    </header>
  );
}
