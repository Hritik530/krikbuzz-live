"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Archive, RefreshCw } from "lucide-react";
import { api } from "@/services/api";
import { MatchCard } from "@/components/MatchCard";
import { MatchCardSkeleton } from "@/components/Skeletons";
import { cn } from "@/lib/utils";

export default function ArchivesPage() {
  const [tab, setTab] = useState<"COMPLETED" | "REPLAY">("COMPLETED");

  const { data, isLoading, isError, refetch, isFetching } = useQuery({
    queryKey: ["matches", "archives", tab],
    queryFn: () =>
      tab === "REPLAY"
        ? api.listMatches({ mode: "REPLAY" })
        : api.listMatches({ mode: "LIVE", status: "COMPLETED" }),
  });

  const matches = data?.matches ?? [];

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-line bg-white p-4 sm:p-5 shadow-card flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-ink-primary flex items-center gap-2">
            <Archive className="h-5 w-5 text-brand" />
            Match Archives
          </h1>
          <p className="mt-1 text-xs text-ink-secondary">
            Completed results and verified historical replay matches stored from real cricket data.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex rounded-md border border-line bg-surface-subtle p-0.5">
            <button
              type="button"
              onClick={() => setTab("COMPLETED")}
              className={cn(
                "rounded px-3 py-1 text-xs font-semibold transition",
                tab === "COMPLETED" ? "bg-brand text-white" : "text-ink-secondary hover:text-ink-primary",
              )}
            >
              Completed Results
            </button>
            <button
              type="button"
              onClick={() => setTab("REPLAY")}
              className={cn(
                "rounded px-3 py-1 text-xs font-semibold transition",
                tab === "REPLAY" ? "bg-purple-600 text-white" : "text-ink-secondary hover:text-ink-primary",
              )}
            >
              Replay Archive
            </button>
          </div>
          <button
            type="button"
            onClick={() => void refetch()}
            aria-label="Refresh archives"
            className="inline-flex h-8 w-8 items-center justify-center rounded border border-line bg-white text-ink-secondary hover:text-brand-dark"
          >
            <RefreshCw className={cn("h-3.5 w-3.5", isFetching && "animate-spin")} />
          </button>
        </div>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {[1, 2, 3].map((i) => (
            <MatchCardSkeleton key={i} />
          ))}
        </div>
      ) : isError ? (
        <div className="rounded-lg border border-red-200 bg-red-50 p-6 text-center text-sm text-red-700">
          Failed to load archive matches.
        </div>
      ) : matches.length === 0 ? (
        <div className="rounded-lg border border-dashed border-line-strong bg-white p-10 text-center shadow-card">
          <p className="text-sm font-semibold text-ink-primary">
            {tab === "REPLAY"
              ? "No verified historical replay matches archived yet."
              : "No completed match results available right now."}
          </p>
          <p className="mt-1 text-xs text-ink-secondary">
            {data?.message || "Archived records come strictly from verified provider snapshots."}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {matches.map((m) => (
            <MatchCard key={m.id} match={m} />
          ))}
        </div>
      )}
    </div>
  );
}
