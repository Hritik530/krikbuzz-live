"use client";

import Link from "next/link";
import type { MatchListItemDTO } from "@krikbuzz/shared-types";
import { AlertTriangle, Clock, MapPin } from "lucide-react";
import { FreshnessBadge } from "./FreshnessBadge";
import { formatRelativeTimestamp } from "@/lib/utils";

function TeamRow({
  name,
  shortName,
  logoUrl,
  scoreText,
  oversText,
}: {
  name: string;
  shortName: string | null;
  logoUrl: string | null;
  scoreText?: string;
  oversText?: string;
}) {
  return (
    <div className="flex items-center justify-between gap-3 py-1.5">
      <div className="flex items-center gap-2.5 min-w-0">
        {logoUrl ? (
          <img
            src={logoUrl}
            alt={name}
            className="h-6 w-6 rounded-full object-cover border border-pitch-700 bg-pitch-800 shrink-0"
          />
        ) : (
          <div className="flex h-6 w-6 items-center justify-center rounded-full border border-pitch-700 bg-pitch-800 text-[10px] font-bold text-slate-300 shrink-0">
            {(shortName || name).slice(0, 2).toUpperCase()}
          </div>
        )}
        <span className="truncate font-semibold text-sm text-white">{name}</span>
      </div>
      <div className="text-right shrink-0">
        {scoreText ? (
          <div className="font-mono text-sm font-bold text-white">
            {scoreText}{" "}
            {oversText && <span className="text-xs font-normal text-slate-400">({oversText})</span>}
          </div>
        ) : (
          <span className="text-xs text-slate-500">—</span>
        )}
      </div>
    </div>
  );
}

export function MatchCard({ match }: { match: MatchListItemDTO }) {
  const innA = match.innings.filter((i) => i.battingTeamId === match.teamA.id).at(-1);
  const innB = match.innings.filter((i) => i.battingTeamId === match.teamB.id).at(-1);

  return (
    <Link
      href={`/matches/${match.id}`}
      className="group block rounded-2xl border border-pitch-800 bg-pitch-900 p-4 hover:border-turf-500/50 hover:bg-pitch-800/80 transition"
    >
      <div className="flex items-start justify-between gap-2 mb-3">
        <div className="min-w-0">
          <div className="text-[11px] font-medium text-turf-400 truncate">
            {match.seriesName || "Verified Fixture"} · {match.format}
          </div>
          <div className="text-[11px] text-slate-400 flex items-center gap-1 mt-0.5 truncate">
            <span className="uppercase font-semibold text-slate-300">{match.status.replace("_", " ")}</span>
            {match.venue && (
              <>
                <span>•</span>
                <MapPin className="h-3 w-3 shrink-0" />
                <span className="truncate">{match.venue}</span>
              </>
            )}
          </div>
        </div>
        <FreshnessBadge freshness={match.dataFreshness} mode={match.matchMode} />
      </div>

      <div className="divide-y divide-pitch-800/80">
        <TeamRow
          name={match.teamA.name}
          shortName={match.teamA.shortName}
          logoUrl={match.teamA.logoUrl}
          scoreText={innA ? `${innA.runs}/${innA.wickets}` : undefined}
          oversText={innA?.overs}
        />
        <TeamRow
          name={match.teamB.name}
          shortName={match.teamB.shortName}
          logoUrl={match.teamB.logoUrl}
          scoreText={innB ? `${innB.runs}/${innB.wickets}` : undefined}
          oversText={innB?.overs}
        />
      </div>

      {!match.scoreReconciled && (
        <div className="mt-2 flex items-center gap-1.5 rounded-lg bg-amber-500/10 border border-amber-500/30 px-2.5 py-1 text-[11px] text-amber-300">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">Score reconciliation check flagged</span>
        </div>
      )}

      <div className="mt-3 flex items-center justify-between gap-2 border-t border-pitch-800/80 pt-2.5 text-[11px] text-slate-400">
        <span className="truncate text-slate-300">
          {match.resultText ||
            match.statusNote ||
            (match.startTime ? `Starts ${new Date(match.startTime).toLocaleString()}` : "Schedule pending")}
        </span>
        <span className="inline-flex items-center gap-1 shrink-0 text-slate-400">
          <Clock className="h-3 w-3" />
          {formatRelativeTimestamp(match.sourceUpdatedAt ?? match.lastSuccessfulSyncAt)}
        </span>
      </div>
    </Link>
  );
}
