"use client";

import type { DataFreshness, MatchMode } from "@krikbuzz/shared-types";
import { cn } from "@/lib/utils";

export function FreshnessBadge({
  freshness,
  mode,
}: {
  freshness: DataFreshness;
  mode: MatchMode;
}) {
  if (mode === "REPLAY") {
    return (
      <span
        className="inline-flex items-center gap-1 rounded-full border border-purple-200 bg-purple-50 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-purple-700 shrink-0"
        title="Historical verified replay — not a live match"
      >
        <span className="h-1.5 w-1.5 rounded-full bg-purple-500" />
        REPLAY
      </span>
    );
  }

  const styles: Record<DataFreshness, string> = {
    FRESH: "border-emerald-200 bg-emerald-50 text-emerald-700",
    DELAYED: "border-amber-200 bg-amber-50 text-amber-800",
    STALE: "border-orange-200 bg-orange-50 text-orange-800",
    UNAVAILABLE: "border-red-200 bg-red-50 text-red-700",
  };

  const dots: Record<DataFreshness, string> = {
    FRESH: "bg-emerald-500 animate-pulse",
    DELAYED: "bg-amber-500",
    STALE: "bg-orange-500",
    UNAVAILABLE: "bg-red-500",
  };

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide shrink-0",
        styles[freshness],
      )}
    >
      <span className={cn("h-1.5 w-1.5 rounded-full", dots[freshness])} />
      {freshness}
    </span>
  );
}
