"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { MatchFormat, MatchMode, MatchStatus } from "@krikbuzz/shared-types";
import { AlertCircle, Radio, RefreshCw, Tv } from "lucide-react";
import { api } from "@/services/api";
import { MatchCard } from "@/components/MatchCard";
import { cn } from "@/lib/utils";

const STATUS_TABS: Array<{ label: string; value?: MatchStatus }> = [
  { label: "Live", value: "LIVE" },
  { label: "Upcoming", value: "UPCOMING" },
  { label: "Completed", value: "COMPLETED" },
  { label: "All", value: undefined },
];

const FORMATS: Array<MatchFormat | "ALL"> = ["ALL", "T20", "ODI", "TEST", "T10"];

export default function MatchCentrePage() {
  const [mode, setMode] = useState<MatchMode>("LIVE");
  const [status, setStatus] = useState<MatchStatus | undefined>("LIVE");
  const [format, setFormat] = useState<MatchFormat | "ALL">("ALL");

  const { data, isLoading, isError, error, refetch, isFetching } = useQuery({
    queryKey: ["matches", { mode, status, format }],
    queryFn: () =>
      api.listMatches({
        mode,
        status: mode === "REPLAY" ? undefined : status,
        format: format === "ALL" ? undefined : format,
      }),
    refetchInterval: 20_000,
  });

  const matches = data?.matches ?? [];

  return (
    <div className="space-y-6">
      {/* Hero Header */}
      <section className="rounded-3xl border border-pitch-800 bg-gradient-to-br from-pitch-900 via-pitch-900 to-turf-600/10 p-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full border border-turf-500/30 bg-turf-500/10 px-3 py-1 text-xs font-medium text-turf-300 mb-3">
              <Radio className="h-3.5 w-3.5 animate-pulse" />
              Verified Real-Time Cricket Match Centre
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
              Match Centre
            </h1>
            <p className="mt-1 text-sm text-slate-400 max-w-xl">
              Scores, scorecards, and ball-by-ball updates sourced strictly from configured cricket data providers. No simulated or fabricated data is ever shown as live.
            </p>
          </div>

          <div className="flex items-center gap-2 self-start">
            <div className="inline-flex rounded-xl border border-pitch-700 bg-pitch-950 p-1">
              <button
                type="button"
                onClick={() => {
                  setMode("LIVE");
                  setStatus("LIVE");
                }}
                className={cn(
                  "rounded-lg px-3 py-1.5 text-xs font-semibold transition flex items-center gap-1.5",
                  mode === "LIVE"
                    ? "bg-turf-600 text-white"
                    : "text-slate-400 hover:text-white",
                )}
              >
                <Radio className="h-3.5 w-3.5" />
                LIVE Mode
              </button>
              <button
                type="button"
                onClick={() => setMode("REPLAY")}
                className={cn(
                  "rounded-lg px-3 py-1.5 text-xs font-semibold transition flex items-center gap-1.5",
                  mode === "REPLAY"
                    ? "bg-purple-600 text-white"
                    : "text-slate-400 hover:text-white",
                )}
              >
                <Tv className="h-3.5 w-3.5" />
                REPLAY Mode
              </button>
            </div>
            <button
              type="button"
              onClick={() => void refetch()}
              className="rounded-xl border border-pitch-700 bg-pitch-900 p-2 text-slate-300 hover:bg-pitch-800 hover:text-white transition"
              aria-label="Refresh matches"
            >
              <RefreshCw className={cn("h-4 w-4", isFetching && "animate-spin")} />
            </button>
          </div>
        </div>
      </section>

      {/* Provider Config Warning */}
      {data && !data.providerConfigured && mode === "LIVE" && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm text-amber-200"
        >
          <AlertCircle className="h-5 w-5 text-amber-400 shrink-0 mt-0.5" />
          <div>
            <div className="font-semibold">Live Cricket Data Provider Not Configured</div>
            <p className="mt-0.5 text-xs text-amber-200/80">
              Set <code className="rounded bg-black/30 px-1 py-0.5">CRICKET_PROVIDER</code> (e.g.{" "}
              <code className="rounded bg-black/30 px-1 py-0.5">sportmonks</code> or{" "}
              <code className="rounded bg-black/30 px-1 py-0.5">cricketdata</code>) and{" "}
              <code className="rounded bg-black/30 px-1 py-0.5">CRICKET_PROVIDER_API_KEY</code> in{" "}
              <code className="rounded bg-black/30 px-1 py-0.5">.env</code> to load verified live matches.
              Krikbuzz Live never replaces missing provider data with fictional matches.
            </p>
          </div>
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        {mode === "LIVE" ? (
          <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Match status filter">
            {STATUS_TABS.map((tab) => (
              <button
                key={tab.label}
                type="button"
                role="tab"
                aria-selected={status === tab.value}
                onClick={() => setStatus(tab.value)}
                className={cn(
                  "rounded-full px-4 py-1.5 text-xs font-semibold border transition",
                  status === tab.value
                    ? "border-turf-500/60 bg-turf-500/15 text-turf-300"
                    : "border-pitch-800 bg-pitch-900 text-slate-400 hover:text-white",
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>
        ) : (
          <div className="text-xs font-medium text-purple-300">
            Showing verified historical replay matches only (never live matches).
          </div>
        )}

        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {FORMATS.map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFormat(f)}
              className={cn(
                "rounded-lg px-2.5 py-1 text-[11px] font-semibold border transition shrink-0",
                format === f
                  ? "border-slate-500 bg-pitch-800 text-white"
                  : "border-pitch-800 bg-pitch-950 text-slate-400 hover:text-slate-200",
              )}
            >
              {f}
            </button>
          ))}
        </div>
      </div>

      {/* Content */}
      {isLoading ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="h-44 animate-pulse rounded-2xl border border-pitch-800 bg-pitch-900/60"
            />
          ))}
        </div>
      ) : isError ? (
        <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 p-6 text-center">
          <p className="text-sm font-semibold text-rose-300">Failed to load matches from the backend API</p>
          <p className="mt-1 text-xs text-rose-200/80">
            {error instanceof Error ? error.message : "Backend server may be unreachable."}
          </p>
          <button
            type="button"
            onClick={() => void refetch()}
            className="mt-4 rounded-lg bg-rose-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-rose-500"
          >
            Retry
          </button>
        </div>
      ) : matches.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-pitch-700 bg-pitch-900/50 p-10 text-center">
          <p className="text-base font-semibold text-white">
            {mode === "LIVE" && status === "LIVE"
              ? "No live matches currently available."
              : mode === "REPLAY"
                ? "No verified historical replay matches loaded yet."
                : "No matches found for the selected filter."}
          </p>
          <p className="mt-1.5 text-xs text-slate-400 max-w-md mx-auto">
            {data?.message ||
              (mode === "REPLAY"
                ? "Use the CLI importer (importReplayMatch.ts) with a verified Cricsheet JSON match file to add a replay match."
                : "Real match records appear here automatically once synchronized from the configured cricket data provider.")}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
          {matches.map((match) => (
            <MatchCard key={match.id} match={match} />
          ))}
        </div>
      )}
    </div>
  );
}
