"use client";

import { useRef } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { MatchListItemDTO } from "@krikbuzz/shared-types";
import { api } from "@/services/api";
import { cn, formatMatchStatusLabel } from "@/lib/utils";

function formatStripSummary(match: MatchListItemDTO): string {
  const innA = match.innings.filter((i) => i.battingTeamId === match.teamA.id).at(-1);
  const innB = match.innings.filter((i) => i.battingTeamId === match.teamB.id).at(-1);
  const aCode = match.teamA.shortName || match.teamA.name.slice(0, 3).toUpperCase();
  const bCode = match.teamB.shortName || match.teamB.name.slice(0, 3).toUpperCase();

  if (match.status === "LIVE" || match.status === "INNINGS_BREAK") {
    const scorePart = innB
      ? `${bCode} ${innB.runs}/${innB.wickets} (${innB.overs})`
      : innA
        ? `${aCode} ${innA.runs}/${innA.wickets} (${innA.overs})`
        : `${aCode} vs ${bCode}`;
    return `${scorePart}`;
  }

  if (match.status === "COMPLETED") {
    return `${aCode} vs ${bCode}`;
  }

  if (match.status === "UPCOMING") {
    return `${aCode} vs ${bCode}`;
  }

  return `${aCode} vs ${bCode}`;
}

function getStatusPillClass(match: MatchListItemDTO): string {
  if (match.matchMode === "REPLAY") return "text-purple-300";
  switch (match.status) {
    case "LIVE":
      return "text-emerald-400";
    case "INNINGS_BREAK":
    case "DELAYED":
      return "text-amber-300";
    case "UPCOMING":
      return "text-amber-200";
    case "COMPLETED":
      return "text-neutral-400";
    default:
      return "text-neutral-400";
  }
}

export function LiveMatchStrip() {
  const scrollRef = useRef<HTMLDivElement>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["matches", "strip"],
    queryFn: () => api.listMatches({}),
    refetchInterval: 25_000,
    staleTime: 10_000,
  });

  const matches = data?.matches ?? [];

  const scrollBy = (delta: number) => {
    scrollRef.current?.scrollBy({ left: delta, behavior: "smooth" });
  };

  return (
    <div className="w-full bg-charcoal text-white border-b border-charcoal-border">
      <div className="mx-auto flex h-10 max-w-[1200px] items-center gap-1 px-2 sm:px-4">
        <Link
          href="/"
          className="hidden sm:inline-flex items-center px-2.5 h-full text-[11px] font-bold uppercase tracking-wider text-neutral-300 bg-charcoal-dark shrink-0 border-r border-charcoal-border"
        >
          MATCHES
        </Link>

        <button
          type="button"
          onClick={() => scrollBy(-260)}
          aria-label="Scroll matches left"
          className="hidden md:inline-flex h-7 w-7 items-center justify-center rounded text-neutral-400 hover:bg-charcoal-hover hover:text-white shrink-0 transition"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>

        <div
          ref={scrollRef}
          className="flex-1 flex items-center gap-1 overflow-x-auto no-scrollbar h-full min-w-0"
        >
          {isLoading ? (
            <div className="flex items-center gap-2 px-2">
              {[1, 2, 3, 4].map((i) => (
                <div
                  key={i}
                  className="h-5 w-32 animate-pulse rounded bg-charcoal-hover shrink-0"
                />
              ))}
            </div>
          ) : matches.length === 0 ? (
            <div className="px-3 text-xs text-neutral-400 whitespace-nowrap truncate">
              {data && !data.providerConfigured
                ? "Connect cricket data provider to populate live match strip"
                : "No live or scheduled matches available right now"}
            </div>
          ) : (
            matches.slice(0, 12).map((match) => {
              const label =
                match.matchMode === "REPLAY"
                  ? "REPLAY"
                  : formatMatchStatusLabel(match.status);
              return (
                <Link
                  key={match.id}
                  href={`/matches/${match.id}`}
                  className="inline-flex items-center gap-2 h-full px-3 text-xs whitespace-nowrap hover:bg-charcoal-hover transition shrink-0 border-r border-charcoal-border/60 last:border-r-0"
                >
                  <span className="font-medium text-neutral-100">
                    {formatStripSummary(match)}
                  </span>
                  <span
                    className={cn(
                      "text-[10px] font-bold uppercase tracking-wide",
                      getStatusPillClass(match),
                    )}
                  >
                    {match.status === "LIVE" && match.matchMode === "LIVE" && (
                      <span className="inline-block h-1.5 w-1.5 rounded-full bg-emerald-400 mr-1 align-middle animate-pulse" />
                    )}
                    {label}
                  </span>
                </Link>
              );
            })
          )}
        </div>

        <button
          type="button"
          onClick={() => scrollBy(260)}
          aria-label="Scroll matches right"
          className="hidden md:inline-flex h-7 w-7 items-center justify-center rounded text-neutral-400 hover:bg-charcoal-hover hover:text-white shrink-0 transition"
        >
          <ChevronRight className="h-4 w-4" />
        </button>

        <Link
          href="/schedule"
          className="hidden sm:inline-flex items-center px-2.5 h-full text-[11px] font-semibold uppercase tracking-wide text-neutral-300 hover:text-white hover:bg-charcoal-hover shrink-0 border-l border-charcoal-border transition"
        >
          ALL
        </Link>
      </div>
    </div>
  );
}
