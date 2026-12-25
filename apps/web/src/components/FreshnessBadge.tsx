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
        className="inline-flex items-center gap-1.5 rounded-full border border-purple-500/40 bg-purple-500/15 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-purple-300"
        title="Historical verified replay — not a live match"
      >
        <span className="h-1.5 w-1.5 rounded-full bg-purple-400" />
        DEMO REPLAY
      </span>
    );
  }

  const styles: Record<DataFreshness, string> = {
    FRESH: "border-turf-500/40 bg-turf-500/15 text-turf-300",
    DELAYED: "border-amber-500/40 bg-amber-500/15 text-amber-300",
    STALE: "border-orange-500/40 bg-orange-500/15 text-orange-300",
    UNAVAILABLE: "border-rose-500/40 bg-rose-500/15 text-rose-300",
  };

  const dots: Record<DataFreshness, string> = {
    FRESH: "bg-turf-400 animate-pulse",
    DELAYED: "bg-amber-400",
    STALE: "bg-orange-400",
    UNAVAILABLE: "bg-rose-400",
  };

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide",
        styles[freshness],
      )}
    >
      <span className={cn("h-1.5 w-1.5 rounded-full", dots[freshness])} />
      {freshness}
    </span>
  );
}
