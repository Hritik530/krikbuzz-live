"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ChevronDown,
  LogOut,
  Menu,
  ShieldCheck,
  User as UserIcon,
  X,
} from "lucide-react";
import { useAuthStore } from "@/store/authStore";
import { cn } from "@/lib/utils";

const PRIMARY_LINKS = [
  { href: "/", label: "Live Scores" },
  { href: "/schedule", label: "Schedule" },
  { href: "/archives", label: "Archives" },
  { href: "/news", label: "News" },
  { href: "/series", label: "Series" },
  { href: "/teams", label: "Teams" },
  { href: "/rankings", label: "Rankings" },
];

const MORE_LINKS = [
  { href: "/?mode=REPLAY", label: "Historical Replay Mode" },
  { href: "/news?category=WOMENS", label: "Women's Cricket News" },
  { href: "/news?category=LEAGUES", label: "IPL & T20 Leagues" },
  { href: "/news?category=PLAYER", label: "Player Updates" },
];

export function Navbar() {
  const pathname = usePathname();
  const { user, clearSession } = useAuthStore();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMobileOpen(false);
    setMoreOpen(false);
  }, [pathname]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (moreRef.current && !moreRef.current.contains(e.target as Node)) {
        setMoreOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const isActive = (href: string) => {
    if (href === "/") return pathname === "/";
    return pathname.startsWith(href);
  };

  return (
    <header className="sticky top-0 z-50 w-full bg-brand text-white shadow-sm">
      <div className="mx-auto flex h-12 sm:h-14 max-w-[1200px] items-center justify-between gap-2 px-3 sm:px-4">
        {/* Left: Original Krikbuzz Live Brand Logo */}
        <div className="flex items-center gap-4 min-w-0">
          <Link
            href="/"
            className="flex items-center gap-2 shrink-0 group focus:outline-none"
            aria-label="Krikbuzz Live Home"
          >
            <svg
              width="28"
              height="28"
              viewBox="0 0 32 32"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              aria-hidden="true"
              className="shrink-0"
            >
              <rect width="32" height="32" rx="7" fill="#FFFFFF" />
              <circle cx="16" cy="16" r="9" fill="#009879" />
              <path
                d="M11 10.5C13.8 13.5 13.8 18.5 11 21.5M21 10.5C18.2 13.5 18.2 18.5 21 21.5"
                stroke="#FFFFFF"
                strokeWidth="1.75"
                strokeLinecap="round"
              />
              <circle cx="16" cy="16" r="2" fill="#FFFFFF" />
            </svg>
            <div className="leading-none">
              <span className="text-[17px] sm:text-lg font-extrabold tracking-tight text-white">
                krikbuzz
              </span>
              <span className="ml-1 rounded bg-white/20 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-white align-middle">
                Live
              </span>
            </div>
          </Link>

          {/* Desktop Navigation Links */}
          <nav
            className="hidden lg:flex items-center gap-0.5"
            aria-label="Main navigation"
          >
            {PRIMARY_LINKS.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className={cn(
                  "px-2.5 py-1.5 rounded text-[13px] font-medium whitespace-nowrap transition",
                  isActive(link.href)
                    ? "bg-brand-darker/70 text-white font-semibold"
                    : "text-white/95 hover:bg-brand-dark hover:text-white",
                )}
              >
                {link.label}
              </Link>
            ))}

            {/* More dropdown */}
            <div className="relative" ref={moreRef}>
              <button
                type="button"
                onClick={() => setMoreOpen((v) => !v)}
                aria-expanded={moreOpen}
                aria-haspopup="menu"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded text-[13px] font-medium text-white/95 hover:bg-brand-dark hover:text-white whitespace-nowrap transition"
              >
                More
                <ChevronDown className={cn("h-3.5 w-3.5 transition", moreOpen && "rotate-180")} />
              </button>
              {moreOpen && (
                <div
                  role="menu"
                  className="absolute left-0 top-full mt-1.5 w-52 rounded-lg border border-line bg-white py-1.5 text-ink-primary shadow-lg z-50"
                >
                  {MORE_LINKS.map((item) => (
                    <Link
                      key={item.href}
                      href={item.href}
                      role="menuitem"
                      onClick={() => setMoreOpen(false)}
                      className="block px-3.5 py-2 text-[13px] text-ink-primary hover:bg-surface-subtle hover:text-brand-dark transition"
                    >
                      {item.label}
                    </Link>
                  ))}
                </div>
              )}
            </div>
          </nav>
        </div>

        {/* Right: User Profile / Login + Mobile Menu Toggle */}
        <div className="flex items-center gap-2 shrink-0">
          {user ? (
            <div className="flex items-center gap-1.5">
              <div className="hidden sm:flex items-center gap-1.5 rounded-full bg-brand-darker/50 px-2.5 py-1 text-xs font-medium text-white">
                {user.role === "ADMIN" ? (
                  <ShieldCheck className="h-3.5 w-3.5 text-amber-300" />
                ) : (
                  <UserIcon className="h-3.5 w-3.5 text-white/90" />
                )}
                <span className="max-w-[110px] truncate">{user.name}</span>
                {user.role === "ADMIN" && (
                  <span className="rounded bg-amber-400/25 px-1 py-0.5 text-[9px] font-bold text-amber-100">
                    ADMIN
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={clearSession}
                aria-label="Log out"
                className="inline-flex items-center gap-1 rounded-full border border-white/30 bg-white/10 px-2.5 py-1 text-xs font-medium text-white hover:bg-white/20 transition"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Logout</span>
              </button>
            </div>
          ) : (
            <Link
              href="/auth"
              className="inline-flex items-center gap-1.5 rounded-full border border-white/35 bg-white/10 px-3 py-1 text-xs sm:text-[13px] font-semibold text-white hover:bg-white/20 transition whitespace-nowrap"
            >
              <UserIcon className="h-3.5 w-3.5" />
              <span>Login</span>
            </Link>
          )}

          {/* Mobile / Tablet Hamburger */}
          <button
            type="button"
            onClick={() => setMobileOpen((v) => !v)}
            aria-label={mobileOpen ? "Close menu" : "Open menu"}
            aria-expanded={mobileOpen}
            className="lg:hidden inline-flex h-8 w-8 items-center justify-center rounded text-white hover:bg-brand-dark transition"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Navigation Drawer */}
      {mobileOpen && (
        <div className="lg:hidden border-t border-white/15 bg-brand-dark">
          <nav className="mx-auto max-w-[1200px] px-3 py-2.5 grid grid-cols-2 gap-1" aria-label="Mobile navigation">
            {PRIMARY_LINKS.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className={cn(
                  "rounded-md px-3 py-2 text-sm font-medium transition",
                  isActive(link.href)
                    ? "bg-brand-darker text-white font-semibold"
                    : "text-white/95 hover:bg-white/10",
                )}
              >
                {link.label}
              </Link>
            ))}
            <div className="col-span-2 mt-1 pt-2 border-t border-white/15 grid grid-cols-2 gap-1">
              {MORE_LINKS.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className="rounded-md px-3 py-1.5 text-xs text-white/85 hover:bg-white/10 transition"
                >
                  {item.label}
                </Link>
              ))}
            </div>
            {user && (
              <div className="col-span-2 mt-1 pt-2 border-t border-white/15 flex items-center justify-between px-3 py-1 text-xs text-white/90">
                <span className="truncate font-medium">{user.name} ({user.role})</span>
              </div>
            )}
          </nav>
        </div>
      )}
    </header>
  );
}
