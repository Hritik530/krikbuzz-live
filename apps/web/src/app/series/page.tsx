"use client";

import { Suspense, useMemo } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import type { MatchFormat, MatchListItemDTO } from "@krikbuzz/shared-types";
import { Trophy } from "lucide-react";
import { api } from "@/services/api";

function SeriesContent() {
  const searchParams = useSearchParams();
  const formatFilter = searchParams.get("format")?.toUpperCase() as MatchFormat | undefined;

  const { data, isLoading, isError } = useQuery({
    queryKey: ["matches", "series", formatFilter],
    queryFn: () =>
      api.listMatches({
        format:
          formatFilter && ["TEST", "ODI", "T20", "T10", "OTHER"].includes(formatFilter)
            ? formatFilter
            : undefined,
      }),
  });

  const grouped = useMemo(() => {
    const map = new Map<string, MatchListItemDTO[]>();
    for (const m of data?.matches ?? []) {
      const key = m.seriesName || "Unclassified Fixtures";
      const list = map.get(key) ?? [];
      list.push(m);
      map.set(key, list);
    }
    return [...map.entries()];
  }, [data?.matches]);

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-line bg-white p-4 sm:p-5 shadow-card">
        <h1 className="text-xl font-bold text-ink-primary flex items-center gap-2">
          <Trophy className="h-5 w-5 text-brand" />
          {formatFilter ? `${formatFilter} Series & Leagues` : "Series & Tournaments"}
        </h1>
        <p className="mt-1 text-xs text-ink-secondary">
          Series grouped dynamically from real matches returned by the configured cricket data provider.
        </p>
      </div>

      {isLoading ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-28 animate-pulse rounded-lg border border-line bg-white" />
          ))}
        </div>
      ) : isError ? (
        <div className="rounded-lg border border-red-200 bg-red-50 p-6 text-center text-sm text-red-700">
          Failed to load series data.
        </div>
      ) : grouped.length === 0 ? (
        <div className="rounded-lg border border-dashed border-line-strong bg-white p-10 text-center shadow-card">
          <p className="text-sm font-semibold text-ink-primary">
            No series available from the provider right now.
          </p>
          <p className="mt-1 text-xs text-ink-secondary">
            Series entries are never hardcoded and appear once real fixtures are synchronized.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {grouped.map(([seriesName, matches]) => (
            <section
              key={seriesName}
              className="rounded-lg border border-line bg-white shadow-card overflow-hidden"
            >
              <div className="flex items-center justify-between border-b border-line bg-surface-subtle px-4 py-2.5">
                <h2 className="text-sm font-bold text-ink-primary">{seriesName}</h2>
                <span className="text-[11px] font-semibold text-ink-secondary">
                  {matches.length} match{matches.length === 1 ? "" : "es"}
                </span>
              </div>
              <ul className="divide-y divide-line">
                {matches.map((m) => (
                  <li key={m.id}>
                    <Link
                      href={`/matches/${m.id}`}
                      className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-xs hover:bg-surface-subtle transition"
                    >
                      <div>
                        <div className="font-semibold text-ink-primary">{m.title}</div>
                        <div className="text-ink-secondary text-[11px]">
                          {m.format} {m.venue ? `· ${m.venue}` : ""}
                        </div>
                      </div>
                      <span className="text-[11px] font-bold uppercase text-brand">
                        {m.status.replace("_", " ")} →
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

export default function SeriesPage() {
  return (
    <Suspense fallback={<div className="h-40 animate-pulse rounded-lg bg-white border border-line" />}>
      <SeriesContent />
    </Suspense>
  );
}
