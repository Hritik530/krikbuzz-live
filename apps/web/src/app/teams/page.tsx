"use client";

import { Suspense, useMemo } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import type { MatchListItemDTO, TeamDTO } from "@krikbuzz/shared-types";
import { Users } from "lucide-react";
import { api } from "@/services/api";

function TeamsContent() {
  const searchParams = useSearchParams();
  const filter = searchParams.get("filter")?.toLowerCase() ?? "";

  const { data, isLoading, isError } = useQuery({
    queryKey: ["matches", "teams"],
    queryFn: () => api.listMatches({}),
  });

  const teams = useMemo(() => {
    const map = new Map<string, { team: TeamDTO; matches: MatchListItemDTO[] }>();
    for (const m of data?.matches ?? []) {
      for (const team of [m.teamA, m.teamB]) {
        const lowerName = team.name.toLowerCase();
        if (filter === "india-men" && (!lowerName.includes("india") || lowerName.includes("women"))) {
          continue;
        }
        if (filter === "india-women" && !(lowerName.includes("india") && lowerName.includes("women"))) {
          continue;
        }
        const entry = map.get(team.id) ?? { team, matches: [] };
        entry.matches.push(m);
        map.set(team.id, entry);
      }
    }
    return [...map.values()].sort((a, b) => a.team.name.localeCompare(b.team.name));
  }, [data?.matches, filter]);

  const title =
    filter === "india-men"
      ? "India Men"
      : filter === "india-women"
        ? "India Women"
        : "Teams";

  return (
    <div className="space-y-4">
      <div className="rounded-lg border border-line bg-white p-4 sm:p-5 shadow-card flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold text-ink-primary flex items-center gap-2">
            <Users className="h-5 w-5 text-brand" />
            {title}
          </h1>
          <p className="mt-1 text-xs text-ink-secondary">
            Teams populated dynamically from verified fixtures and results.
          </p>
        </div>
        {filter && (
          <Link
            href="/teams"
            className="text-xs font-bold text-brand hover:underline"
          >
            Show All Teams
          </Link>
        )}
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="h-24 animate-pulse rounded-lg border border-line bg-white" />
          ))}
        </div>
      ) : isError ? (
        <div className="rounded-lg border border-red-200 bg-red-50 p-6 text-center text-sm text-red-700">
          Failed to load team data.
        </div>
      ) : teams.length === 0 ? (
        <div className="rounded-lg border border-dashed border-line-strong bg-white p-10 text-center shadow-card">
          <p className="text-sm font-semibold text-ink-primary">
            No matching teams available from the provider right now.
          </p>
          <p className="mt-1 text-xs text-ink-secondary">
            Team listings are derived exclusively from real match data — no hardcoded squads or results.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {teams.map(({ team, matches }) => (
            <div
              key={team.id}
              className="rounded-lg border border-line bg-white p-4 shadow-card space-y-2.5"
            >
              <div className="flex items-center gap-3">
                {team.logoUrl ? (
                  <img
                    src={team.logoUrl}
                    alt={team.name}
                    className="h-9 w-9 rounded-full object-cover border border-line bg-surface-subtle"
                  />
                ) : (
                  <span className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-line bg-surface-subtle text-xs font-bold text-ink-secondary">
                    {(team.shortName || team.name).slice(0, 2).toUpperCase()}
                  </span>
                )}
                <div className="min-w-0">
                  <div className="font-bold text-sm text-ink-primary truncate">{team.name}</div>
                  <div className="text-[11px] text-ink-secondary">
                    {matches.length} tracked match{matches.length === 1 ? "" : "es"}
                  </div>
                </div>
              </div>
              <div className="border-t border-line pt-2 space-y-1">
                {matches.slice(0, 2).map((m) => (
                  <Link
                    key={m.id}
                    href={`/matches/${m.id}`}
                    className="block text-[11px] text-brand hover:underline truncate"
                  >
                    {m.title} ({m.status.replace("_", " ")})
                  </Link>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function TeamsPage() {
  return (
    <Suspense fallback={<div className="h-40 animate-pulse rounded-lg bg-white border border-line" />}>
      <TeamsContent />
    </Suspense>
  );
}
