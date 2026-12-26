"use client";

import { Suspense, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import type { MatchFormat } from "@krikbuzz/shared-types";
import { CalendarDays, RefreshCw } from "lucide-react";
import { api } from "@/services/api";
import { MatchCard } from "@/components/MatchCard";
import { MatchCardSkeleton } from "@/components/Skeletons";
import { cn } from "@/lib/utils";

const FORMATS: Array<MatchFormat | "ALL"> = ["ALL", "T20", "ODI", "TEST", "T10"];

function ScheduleContent() {
  const searchParams = useSearchParams();
  const scopeParam = searchParams.get("scope")?.toLowerCase();
  const [format, setFormat] = useState<MatchFormat | "ALL">("ALL");

  const { data, isLoading, isError, refetch, isFetching } = useQuery({
    queryKey: ["matches", "schedule", format],
    queryFn: () =>
      api.listMatches({
        mode: "LIVE",
        format: format === "ALL" ? undefined : format,
      }),
    refetchInterval: 30_000,
  });

  const allMatches = data?.matches ?? [];
  const filtered = allMatches.filter((m) => {
    if (m.status === "COMPLETED" || m.status === "ABANDONED") return false;
    if (!scopeParam) return true;
    const text = `${m.seriesName ?? ""} ${m.title}`.toLowerCase();
    if (scopeParam === "domestic") {
      return /\b(ranji|duleep|sheffield|county|t20 blast|plunket|domestic|premier league|ipl|bbl|psl|cpl|wpl)\b/.test(text);
    }
    if (scopeParam === "international") {
      return !/\b(ranji|duleep|sheffield|county|t20 blast|plunket|domestic)\b/.test(text);
    }
    return true;
  });

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-line bg-white p-4 sm:p-5 shadow-card flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-ink-primary flex items-center gap-2">
            <CalendarDays className="h-5 w-5 text-brand" />
            {scopeParam === "domestic"
              ? "Domestic Cricket Schedule"
              : scopeParam === "international"
                ? "International Cricket Schedule"
                : "Cricket Schedule"}
          </h1>
          <p className="mt-1 text-xs text-ink-secondary">
            Live and upcoming fixtures populated strictly from the configured cricket data provider.
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          {FORMATS.map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFormat(f)}
              className={cn(
                "rounded px-2.5 py-1 text-[11px] font-bold border transition",
                format === f
                  ? "border-brand bg-brand text-white"
                  : "border-line bg-surface-subtle text-ink-secondary hover:text-ink-primary",
              )}
            >
              {f}
            </button>
          ))}
          <button
            type="button"
            onClick={() => void refetch()}
            aria-label="Refresh schedule"
            className="inline-flex h-7 w-7 items-center justify-center rounded border border-line bg-white text-ink-secondary hover:text-brand-dark"
          >
            <RefreshCw className={cn("h-3.5 w-3.5", isFetching && "animate-spin")} />
          </button>
        </div>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <MatchCardSkeleton key={i} />
          ))}
        </div>
      ) : isError ? (
        <div className="rounded-lg border border-red-200 bg-red-50 p-6 text-center text-sm text-red-700">
          Failed to load schedule from the backend API.
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-lg border border-dashed border-line-strong bg-white p-10 text-center shadow-card">
          <p className="text-sm font-semibold text-ink-primary">
            No live or upcoming fixtures available right now.
          </p>
          <p className="mt-1 text-xs text-ink-secondary">
            {data?.message || "Real schedule data appears automatically once synced from the cricket data provider."}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {filtered.map((m) => (
            <MatchCard key={m.id} match={m} />
          ))}
        </div>
      )}
    </div>
  );
}

export default function SchedulePage() {
  return (
    <Suspense fallback={<div className="h-40 animate-pulse rounded-lg bg-white border border-line" />}>
      <ScheduleContent />
    </Suspense>
  );
}
